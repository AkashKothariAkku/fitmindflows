#!/usr/bin/env node
/**
 * FitMindFlows admin - responsive / accessibility audit (re-runnable).
 *
 * Drives a real Chromium (Playwright) through every admin route and every bespoke overlay/state (drawers, modals, kanban,
 * scheduler, palette, mobile nav, permission matrix, SEO panel, ...) at 10 viewports and asserts:
 *   - no page-level horizontal scroll (and lists elements that stick out of the viewport outside a scroll container)
 *   - wide scroll containers carry a visible affordance (.a-hscroll: edge shadows)
 *   - tap targets on touch: every interactive target >= 24px (hard), primary actions/nav/tabs >= 44px
 *   - form controls >= 16px on <= 820px wide viewports (no iOS focus zoom)
 *   - dialogs/drawers stay inside the viewport (height <= viewport) and are full-width sheets on phones,
 *     footer buttons remain reachable when the viewport shrinks for the on-screen keyboard
 *   - sticky header does not hide focused content (scroll-padding-top), viewport-fit=cover (safe-area insets) present
 *   - kanban has a non-drag "Move to" select on touch, scheduler shows an agenda on phones and a week grid on tablets+
 *   - charts stay inside their container; zero page errors / console errors / failed API requests
 *   - optional axe-core run (--axe) at phone width (360) in light and dark
 *
 * Usage (from frontend/):
 *   NEXT_DIST_DIR=.next-adm npm run build && NEXT_DIST_DIR=.next-adm npx next start -p 3200
 *   node scripts/admin-responsive-audit.mjs [--base http://localhost:3200] [--api http://localhost:8000/api/v1]
 *        [--only dashboard,leads-kanban] [--viewports 360x740,1440x900] [--shots ./audit-shots] [--axe]
 *        [--json out.json] [--workers 4]
 *
 * Needs `playwright` (+ `axe-core` for --axe). Resolved from ./node_modules or from $PW_DIR/node_modules.
 * The API only allows the production origin in CORS, so requests to --api are proxied through Playwright's router with
 * permissive CORS headers for the audited origin (no backend change needed). Credentials: the seeded admin and trainer demo
 * accounts (override with ADMIN_EMAIL/ADMIN_PASSWORD/TRAINER_EMAIL/TRAINER_PASSWORD).
 * The script only reads data (plus opens forms / triggers client-side validation); it never saves anything.
 * Exit code 1 if any state x viewport fails.
 */
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";

const arg = (n, d) => { const i = process.argv.indexOf("--" + n); if (i < 0) return d; const v = process.argv[i + 1]; return v === undefined || v.startsWith("--") ? true : v; };
const BASE = String(arg("base", "http://localhost:3200")).replace(/\/$/, "");
const API = String(arg("api", "http://localhost:8000/api/v1")).replace(/\/$/, "");
const ONLY = arg("only") ? String(arg("only")).split(",") : null;
const SHOTS = arg("shots") ? path.resolve(String(arg("shots"))) : null;
const AXE = !!arg("axe", false);
const JSON_OUT = arg("json") ? String(arg("json")) : null;
const WORKERS = Number(arg("workers", 4));
const CRED = {
  admin: [process.env.ADMIN_EMAIL || "admin@fitmindflows.com", process.env.ADMIN_PASSWORD || "ChangeMe@12345"],
  trainer: [process.env.TRAINER_EMAIL || "trainer@fitmindflows.com", process.env.TRAINER_PASSWORD || "Demo@12345"],
};

const req = createRequire(import.meta.url);
function resolveFrom(mod) {
  for (const d of [process.cwd(), process.env.PW_DIR].filter(Boolean)) { try { return req.resolve(mod, { paths: [d, path.join(d, "node_modules")] }); } catch { /* next */ } }
  return req.resolve(mod);
}
const { chromium } = req(resolveFrom("playwright"));
const AXE_SRC = AXE ? fs.readFileSync(resolveFrom("axe-core/axe.min.js"), "utf8") : "";

const VIEWPORTS = [
  [320, 568, "phone"], [360, 740, "phone"], [390, 844, "phone"], [768, 1024, "tablet"], [820, 1180, "tablet"],
  [1024, 768, "desktop"], [1280, 800, "desktop"], [1440, 900, "desktop"], [1920, 1080, "desktop"], [844, 390, "phone-landscape"],
].map(([w, h, kind]) => ({ w, h, kind, touch: kind !== "desktop", id: `${w}x${h}` }));
const VPS = arg("viewports") ? String(arg("viewports")).split(",").map((s) => VIEWPORTS.find((v) => v.id === s)).filter(Boolean) : VIEWPORTS;

/* ---------------------------------------------------------------- API helpers */
async function login(who) {
  const r = await fetch(`${API}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: CRED[who][0], password: CRED[who][1] }) });
  if (!r.ok) throw new Error(`login ${who} failed: ${r.status}`);
  const j = await r.json();
  return { access: j.access_token ?? j.access, refresh: j.refresh_token ?? j.refresh };
}
const TOK = {};
async function ids() {
  const H = { authorization: `Bearer ${TOK.admin.access}` };
  const first = async (p) => { try { const r = await fetch(API + p, { headers: H }); const j = r.ok ? await r.json() : null; const a = Array.isArray(j) ? j : j?.items ?? []; return a[0]?.id; } catch { return undefined; } };
  return { member: await first("/admin/members?page_size=1"), post: await first("/admin/blog-posts?page_size=1"), page: await first("/admin/pages?page_size=1") };
}

/* ---------------------------------------------------------------- states */
const wait = (page, ms = 250) => page.waitForTimeout(ms);
const settle = async (page) => {
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector(".adm .a-skel"), null, { timeout: 8000 }).catch(() => {});
  await wait(page, 200);
};
const newBtn = (page) => page.locator("main .a-btn-primary:visible").filter({ hasText: /^\s*(New|Session|Add)/ }).first();
const openNew = async (page) => { await newBtn(page).click(); await page.waitForSelector('[role="dialog"]'); await wait(page, 350); };
const openFirstRow = async (page) => { const r = page.locator("tbody tr[tabindex='0']").first(); if (await r.count()) { await r.focus(); await page.keyboard.press("Enter"); await page.waitForSelector('[role="dialog"]', { timeout: 6000 }).catch(() => {}); await wait(page, 500); } };
const tab = async (page, name) => { await page.getByRole("tab", { name }).first().click(); await settle(page); };
const list = (id, p, extra = {}) => ({ id, path: p, ...extra });
const listNew = (id, p) => list(id + "-new", p, { act: openNew, dialog: true });
const listEdit = (id, p) => list(id + "-edit", p, { act: openFirstRow, dialog: true });
const settingsTab = (t) => list("settings-" + t, "/admin/settings", { act: async (p) => { const el = p.getByRole("tab", { name: new RegExp(t === "seo" ? "SEO" : t, "i") }).first(); if (await el.count()) await el.click(); await settle(p); } });

function buildStates(ID) {
  const S = [
    { id: "login", path: "/admin/login", auth: null },
    list("dashboard", "/admin"),
    { id: "mobile-nav", path: "/admin", act: async (p) => { const b = p.getByRole("button", { name: "Open menu" }); if (await b.isVisible()) { await b.click(); await wait(p, 350); } }, dialog: true, only: (v) => v.w < 1024 },
    { id: "cmd-palette", path: "/admin", act: async (p) => { await p.keyboard.press("Control+k"); await p.waitForSelector('[aria-label="Jump to a screen"]'); await wait(p, 200); }, dialog: true },
    list("members", "/admin/members"),
    ID.member && list("member-360", `/admin/members/${ID.member}`),
    ID.member && list("member-360-sale", `/admin/members/${ID.member}`, { act: async (p) => { await p.getByRole("button", { name: /Add subscription/ }).click(); await p.waitForSelector('[role="dialog"]'); await wait(p, 300); }, dialog: true }),
    ID.member && list("member-360-subs", `/admin/members/${ID.member}`, { act: async (p) => tab(p, /Subscriptions/) }),
    list("checkin", "/admin/checkin", { act: async (p) => { await p.getByLabel("Member search").fill("a"); await wait(p, 1200); } }),
    list("checkin-scanner", "/admin/checkin", { act: async (p) => { await p.getByRole("button", { name: /Scan with camera/ }).click(); await p.waitForSelector('[role="dialog"]'); await wait(p, 600); }, dialog: true }),
    list("bookings", "/admin/bookings"),
    list("payments", "/admin/payments"),
    list("leads-kanban", "/admin/leads", { kanban: true }),
    list("leads-list", "/admin/leads", { act: async (p) => { await p.getByRole("button", { name: /^List/ }).click(); await settle(p); } }),
    list("lead-drawer", "/admin/leads", { act: async (p) => { await p.locator("[data-lead-card], .a-card.cursor-grab").first().click({ position: { x: 24, y: 14 } }); await p.waitForSelector('[role="dialog"]'); await wait(p, 500); }, dialog: true }),
    list("coupons", "/admin/coupons"), listNew("coupons", "/admin/coupons"),
    list("offers", "/admin/offers"), list("plans", "/admin/plans"), listEdit("plans", "/admin/plans"),
    list("schedule", "/admin/schedule", { sched: true }),
    list("schedule-session", "/admin/schedule", { sched: true, act: async (p) => { await p.getByRole("button", { name: /^Session/ }).click(); await p.waitForSelector('[role="dialog"]'); await wait(p, 400); }, dialog: true }),
    list("schedule-generate", "/admin/schedule", { sched: true, act: async (p) => { await p.getByRole("button", { name: /Generate/ }).click(); await p.waitForSelector('[role="dialog"]'); await wait(p, 300); }, dialog: true }),
    list("class-templates", "/admin/class-templates"), listNew("class-templates", "/admin/class-templates"),
    list("class-sessions", "/admin/class-sessions"),
    list("workout-plans", "/admin/workout-plans"), listNew("workout-plans", "/admin/workout-plans"), list("diet-plans", "/admin/diet-plans"),
    list("branches", "/admin/branches"), listNew("branches", "/admin/branches"), list("amenities", "/admin/amenities"),
    list("programs", "/admin/programs"), listNew("programs", "/admin/programs"),
    list("trainers", "/admin/trainers"), listNew("trainers", "/admin/trainers"), listEdit("trainers", "/admin/trainers"),
    list("pages", "/admin/pages"),
    ID.page && list("page-builder", `/admin/pages/${ID.page}`, { act: async (p) => { await p.locator("main button[aria-expanded]").first().click(); await wait(p, 400); } }),
    ID.page && list("page-builder-seo", `/admin/pages/${ID.page}`, { act: async (p) => tab(p, /Page & SEO/) }),
    ID.page && list("page-builder-preview", `/admin/pages/${ID.page}`, { act: async (p) => tab(p, /Preview/) }),
    list("blog-posts", "/admin/blog-posts"),
    ID.post && list("blog-editor", `/admin/blog-posts/${ID.post}`),
    ID.post && list("blog-editor-seo", `/admin/blog-posts/${ID.post}`, { act: async (p) => tab(p, /SEO/) }),
    list("blog-editor-media", "/admin/blog-posts/new", { act: async (p) => { await p.getByRole("button", { name: "Insert image" }).click(); await p.waitForSelector('[role="dialog"]'); await wait(p, 900); }, dialog: true }),
    list("blog-categories", "/admin/blog-categories"),
    list("testimonials", "/admin/testimonials"), list("faqs", "/admin/faqs"), listNew("faqs", "/admin/faqs"),
    list("gallery", "/admin/gallery"),
    list("media", "/admin/media", { act: async (p) => { const b = p.locator("main button:has(img)").first(); if (await b.count()) { await b.click(); await wait(p, 300); } } }),
    list("gallery-media-picker", "/admin/gallery", { act: async (p) => { await openNew(p); await p.getByRole("button", { name: /Choose from library/ }).first().click(); await wait(p, 900); }, dialog: true }),
    list("jobs", "/admin/jobs"), list("redirects", "/admin/redirects"),
    list("reports", "/admin/reports"), list("reports-attendance", "/admin/reports", { act: async (p) => tab(p, "Attendance") }), list("reports-retention", "/admin/reports", { act: async (p) => tab(p, "Retention") }),
    list("notifications", "/admin/notifications"),
    list("referrals", "/admin/referrals"),
    list("users", "/admin/users"), listEdit("users", "/admin/users"),
    list("roles", "/admin/roles"), listEdit("roles", "/admin/roles"),
    list("settings", "/admin/settings"), settingsTab("contact"), settingsTab("seo"), settingsTab("integrations"), settingsTab("referrals"),
    list("audit-logs", "/admin/audit-logs"),
    list("audit-log-row", "/admin/audit-logs", { act: async (p) => { await p.locator("tbody tr[tabindex='0']").first().focus(); await p.keyboard.press("Enter"); await p.waitForSelector('[role="dialog"]'); await wait(p, 300); }, dialog: true }),
    list("confirm-delete", "/admin/coupons", { act: async (p) => { const b = p.locator('button[aria-label="Delete"]:visible').first(); if (await b.count()) { await b.click(); await p.waitForSelector('[role="dialog"]'); await wait(p, 300); } }, dialog: true }),
    list("toast-and-validation", "/admin/coupons", { act: async (p) => { await openNew(p); await p.getByRole("button", { name: "Create" }).click(); await wait(p, 500); }, dialog: true }),
    list("forbidden", "/admin/forbidden"),
    // NOTE: an unmatched /admin/* URL currently renders the public site's global-not-found.tsx (Next 15 `experimental.globalNotFound`,
    // configured outside admin/** in next.config.mjs) instead of this app's own `(panel)/not-found.tsx`, so that page is owned by the
    // site team, not the admin panel. We only assert the HTTP status here; its own responsive/a11y issues are out of scope for this audit.
    { id: "not-found", path: "/admin/nope-does-not-exist", auth: null, siteOwned: true },
    list("my-classes-trainer", "/admin/my-classes", { auth: "trainer" }),
  ].filter(Boolean);
  return ONLY ? S.filter((s) => ONLY.includes(s.id)) : S;
}

/* ---------------------------------------------------------------- in-page checks */
const CHECKS = (W) => {
  // On mobile emulation Chrome widens the layout viewport when content overflows, so compare against the device width W.
  const vw = W, vh = window.innerHeight;
  const de = document.documentElement;
  const sel = (el) => { const t = el.tagName.toLowerCase(); const c = typeof el.className === "string" ? el.className.split(/\s+/).filter(Boolean).slice(0, 2).join(".") : ""; const txt = (el.getAttribute("aria-label") || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 24); return `${t}${c ? "." + c : ""}${txt ? ` "${txt}"` : ""}`; };
  const vis = (el) => { const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; try { return el.checkVisibility({ checkVisibilityCSS: true }); } catch { return true; } };
  const clipped = (el) => { for (let p = el.parentElement; p && p !== document.body && p !== de; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.position === "fixed") return false; if (cs.overflowX !== "visible") return true; } return false; };
  const out = { vw, vh, layoutW: window.innerWidth, docScroll: Math.max(de.scrollWidth, document.body.scrollWidth, window.innerWidth) - vw, culprits: [], tiny: [], small: [], primarySmall: [], inputs: [], dialogs: [], affordance: [], charts: [], notes: [] };
  const all = Array.from(document.querySelectorAll("body *"));
  for (const el of all) {
    if (out.culprits.length > 8) break;
    if (el.closest(".sr-only") || !vis(el)) continue;
    const r = el.getBoundingClientRect();
    if ((r.right > vw + 1 || r.left < -1) && !clipped(el)) { const fixed = getComputedStyle(el).position === "fixed"; if (fixed || out.docScroll > 0) out.culprits.push(`${sel(el)} [${Math.round(r.left)}..${Math.round(r.right)}]`); }
  }
  for (const el of all) {
    if (["PRE", "TEXTAREA", "INPUT", "SELECT", "HTML", "BODY"].includes(el.tagName)) continue;
    const cs = getComputedStyle(el);
    if (!["auto", "scroll"].includes(cs.overflowX)) continue;
    if (el.scrollWidth <= el.clientWidth + 1 || !vis(el)) continue;
    if (el.classList.contains("a-hscroll") || el.closest(".a-hscroll")) continue;
    out.affordance.push(sel(el));
  }
  const touch = matchMedia("(pointer: coarse)").matches;
  const cand = Array.from(document.querySelectorAll("a[href],button,input:not([type=hidden]),select,textarea,[role=tab],[role=switch],[role=button],summary"));
  for (const el of cand) {
    if (el.closest(".sr-only") || el.classList.contains("sr-only") || !vis(el) || el.closest("[hidden]")) continue;
    if (el.tagName === "A" && getComputedStyle(el).display === "inline") continue;
    if (el.classList.contains("ProseMirror") || el.closest(".ProseMirror")) continue;
    let tgt = el;
    if (el.tagName === "INPUT" && /checkbox|radio/.test(el.type)) tgt = el.closest("label") || el;
    if (el.tagName === "INPUT" && el.type === "file") continue;
    const r = tgt.getBoundingClientRect();
    const m = Math.min(r.width, r.height);
    const primary = tgt.matches(".a-btn-primary,.a-btn-danger,.a-nav,[role=tab],[role=switch],header button,[role=dialog] .a-bt button,[data-primary]");
    const info = `${sel(tgt)} ${Math.round(r.width)}x${Math.round(r.height)}`;
    if (touch) { if (m < 24) out.tiny.push(info); else if (primary && m < 44) out.primarySmall.push(info); else if (m < 44) out.small.push(info); }
  }
  if (vw <= 820) for (const el of document.querySelectorAll("input,select,textarea")) {
    if (/checkbox|radio|hidden|file|color|range/.test(el.type) || !vis(el) || el.closest(".sr-only") || el.closest(".ProseMirror")) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < 16) out.inputs.push(`${sel(el)} ${fs}px`);
  }
  for (const d of document.querySelectorAll('[role="dialog"]')) {
    if (!vis(d)) continue;
    const r = d.getBoundingClientRect();
    const nav = d.getAttribute("aria-label") === "Navigation menu";
    const foot = Array.from(d.querySelectorAll(".a-bt button, .a-bt a")).filter(vis);
    const footOut = foot.filter((b) => { const q = b.getBoundingClientRect(); return q.bottom > vh + 1 || q.top < -1; }).length;
    out.dialogs.push({ label: d.getAttribute("aria-label") || (d.querySelector("h2")?.textContent ?? ""), nav, w: Math.round(r.width), h: Math.round(r.height), tooTall: r.height > vh + 1 || r.top < -1 || r.bottom > vh + 1, sheet: r.width >= vw - 1, footOut, hasFooter: foot.length > 0 });
  }
  const header = document.querySelector("main")?.parentElement?.querySelector("header");
  out.headerH = header ? Math.round(header.getBoundingClientRect().height) : 0;
  out.scrollPad = parseFloat(getComputedStyle(de).scrollPaddingTop) || 0;
  out.viewportFitCover = !document.querySelector(".adm") || /viewport-fit=cover/.test(document.querySelector("meta[name=viewport]")?.content || "");
  const main = document.querySelector("main");
  if (header && main && scrollY === 0) { out.coverTop = Math.round(main.getBoundingClientRect().top - header.getBoundingClientRect().bottom); }
  for (const c of document.querySelectorAll(".recharts-wrapper")) { const p = (c.closest(".recharts-responsive-container") || c.parentElement).getBoundingClientRect(), r = c.getBoundingClientRect(); if (r.right > p.right + 1 || r.width < 40) out.charts.push(`${Math.round(r.width)} in ${Math.round(p.width)}`); }
  out.kanban = { cards: document.querySelectorAll("[data-lead-card]").length, moveSelects: Array.from(document.querySelectorAll("[data-lead-card] select")).filter(vis).length, board: !!document.querySelector("[data-kanban]") };
  const ag = document.querySelector("[data-view=agenda]"), wk = document.querySelector("[data-view=week]");
  out.sched = { agenda: !!ag && vis(ag), week: !!wk && vis(wk) };
  out.touch = touch;
  return out;
};

/* ---------------------------------------------------------------- verdict */
function verdict(state, vp, c) {
  const f = [];
  if (c.docScroll > 0) f.push(`page h-scroll +${c.docScroll}px${c.culprits.length ? " (" + c.culprits.slice(0, 3).join("; ") + ")" : ""}`);
  else if (c.culprits.length) f.push(`fixed overflow ${c.culprits.slice(0, 2).join("; ")}`);
  if (c.affordance.length) f.push(`scroll container w/o affordance: ${c.affordance.slice(0, 2).join("; ")}`);
  if (c.touch && c.tiny.length) f.push(`tap <24px: ${c.tiny.length} e.g. ${c.tiny[0]}`);
  if (c.touch && c.primarySmall.length) f.push(`primary tap <44px: ${c.primarySmall.length} e.g. ${c.primarySmall[0]}`);
  if (c.inputs.length) f.push(`input <16px: ${c.inputs.length} e.g. ${c.inputs[0]}`);
  for (const d of c.dialogs) {
    if (d.tooTall) f.push(`dialog "${d.label}" exceeds viewport (${d.h}px in ${c.vh}px)`);
    if (vp.w <= 640 && !d.nav && !d.sheet) f.push(`dialog "${d.label}" not a full-width sheet on phone (${d.w}px of ${c.vw}px)`);
    if (d.hasFooter && d.footOut) f.push(`dialog "${d.label}" footer buttons off-screen`);
  }
  if (c.charts.length) f.push(`chart overflow ${c.charts[0]}`);
  if (vp.w < 1024 && c.headerH && c.scrollPad < c.headerH) f.push(`scroll-padding-top ${c.scrollPad} < sticky header ${c.headerH}`);
  if (vp.w < 1024 && !c.viewportFitCover) f.push("viewport-fit=cover missing (safe-area insets inactive)");
  if (c.coverTop < 0) f.push(`sticky header covers content by ${-c.coverTop}px`);
  if (state.kanban) {
    if (!c.kanban.board) f.push("no kanban board found");
    else if (c.touch && c.kanban.cards && c.kanban.moveSelects < c.kanban.cards) f.push(`kanban cards without a non-drag "Move to" select (${c.kanban.moveSelects}/${c.kanban.cards})`);
  }
  if (state.sched) {
    if (vp.w < 768 && !c.sched.agenda) f.push("scheduler not collapsed to agenda on phone");
    if (vp.w >= 768 && !c.sched.week) f.push("scheduler week grid missing on tablet/desktop");
  }
  return f;
}

/* ---------------------------------------------------------------- runner */
async function ctxFor(browser, vp, who, theme) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, hasTouch: vp.touch, isMobile: vp.touch, deviceScaleFactor: vp.touch ? 2 : 1, reducedMotion: "reduce" });
  const origin = new URL(BASE).origin;
  const CORS = { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", "access-control-allow-headers": "authorization,content-type,accept", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS" };
  await ctx.route((u) => u.href.startsWith(API + "/"), async (route) => {
    const rq = route.request();
    if (rq.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    const headers = {}; for (const [k, v] of Object.entries(rq.headers())) if (!["host", "origin", "referer", "content-length"].includes(k)) headers[k] = v;
    try {
      const body = rq.postDataBuffer();
      const r = await fetch(rq.url(), { method: rq.method(), headers, body: body && rq.method() !== "GET" ? body : undefined });
      const buf = Buffer.from(await r.arrayBuffer()); const rh = {}; r.headers.forEach((v, k) => { if (!["content-encoding", "content-length", "transfer-encoding"].includes(k)) rh[k] = v; });
      await route.fulfill({ status: r.status, headers: { ...rh, ...CORS }, body: buf });
    } catch { await route.abort(); }
  });
  if (who) await ctx.addInitScript(([a, r, t]) => { try { localStorage.setItem("fmf_admin_access", a); localStorage.setItem("fmf_admin_refresh", r); localStorage.setItem("fmf_admin_theme", t); } catch { /* ignore */ } }, [TOK[who].access, TOK[who].refresh, theme]);
  else await ctx.addInitScript((t) => { try { localStorage.setItem("fmf_admin_theme", t); } catch { /* ignore */ } }, theme);
  return ctx;
}

async function runState(browser, vp, state, theme, opts = {}) {
  const who = state.auth === undefined ? "admin" : state.auth;
  const ctx = await ctxFor(browser, vp, who, theme);
  const page = await ctx.newPage();
  const errs = [], failedReq = [];
  page.on("pageerror", (e) => errs.push("pageerror: " + e.message.slice(0, 160)));
  page.on("console", (m) => { if (m.type() === "error") { const u = m.location()?.url || ""; errs.push(`console: ${m.text().slice(0, 140)} ${u ? "@" + u.replace(/^https?:\/\/[^/]+/, "").slice(0, 60) : ""}`); } });
  page.on("response", (r) => { const u = r.url(); if (u.startsWith(API) && r.status() >= 400) failedReq.push(`${r.status()} ${r.request().method()} ${u.replace(API, "").slice(0, 70)}`); });
  const res = { state: state.id, vp: vp.id, theme, fails: [], errs: [], failedReq: [], axe: null };
  try {
    const resp = await page.goto(BASE + state.path, { waitUntil: "domcontentloaded" });
    if (state.siteOwned) {
      if (!resp || resp.status() !== 404) res.fails.push(`expected HTTP 404 for ${state.path}, got ${resp?.status()}`);
      await ctx.close(); return res;
    }
    if (resp && resp.status() >= 400) res.fails.push(`HTTP ${resp.status()} for ${state.path}`);
    if (state.auth !== null) await page.waitForSelector("#admin-main, [role=alert]", { timeout: 15000 }).catch(() => res.fails.push("panel did not render"));
    else await page.waitForSelector("form", { timeout: 10000 });
    await settle(page);
    if (state.act) await state.act(page);
    await wait(page, 150);
    if (state.only && !state.only(vp)) { res.na = true; await ctx.close(); return res; }
    const c = await page.evaluate(CHECKS, vp.w);
    res.fails.push(...verdict(state, vp, c));
    res.stats = { small: c.small.length, smallEx: c.small.slice(0, 40) };
    if (vp.kind.startsWith("phone") && state.dialog && !opts.noKeyboard) {
      // on-screen keyboard emulation: shrink the visible area and make sure the sheet still fits with its footer reachable
      const kb = Math.round(vp.h * 0.55);
      await page.setViewportSize({ width: vp.w, height: kb }); await wait(page, 250);
      const k = await page.evaluate(CHECKS, vp.w);
      for (const d of k.dialogs) { if (d.nav) continue; if (d.tooTall) res.fails.push(`keyboard-open: dialog "${d.label}" taller than visible area (${d.h}px in ${kb}px)`); if (d.hasFooter && d.footOut) res.fails.push(`keyboard-open: "${d.label}" footer buttons unreachable`); }
      await page.setViewportSize({ width: vp.w, height: vp.h }); await wait(page, 150);
    }
    if (SHOTS && opts.shot) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${state.id}__${vp.w}__${theme}.png`), fullPage: !state.dialog }); }
    if (AXE && opts.axe) {
      await page.evaluate(AXE_SRC);
      res.axe = await page.evaluate(async () => { const r = await window.axe.run(document, { resultTypes: ["violations"] }); return r.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, ex: (v.nodes[0]?.target || []).join(" ").slice(0, 90) })); });
    }
  } catch (e) { res.fails.push("script error: " + String(e.message).split("\n")[0].slice(0, 140)); }
  res.errs = errs; res.failedReq = failedReq;
  const isRef = state.id === "referrals" || state.id === "settings-referrals";
  const hard = errs.filter((e) => !(isRef && /404/.test(e)) && !/favicon/.test(e) && !(state.id === "not-found" && /404/.test(e)) && !(state.id === "login" && /401/.test(e)));
  if (hard.length) res.fails.push(`${hard.length} console/page error(s): ${hard[0]}`);
  const hardReq = failedReq.filter((r) => !(isRef && /referrals/.test(r) && r.startsWith("404")) && !/\/auth\/refresh/.test(r) && state.id !== "forbidden" && state.id !== "login");
  if (hardReq.length) res.fails.push(`failed API request(s): ${hardReq.slice(0, 2).join(", ")}`);
  await ctx.close();
  return res;
}

/* ---------------------------------------------------------------- main */
(async () => {
  TOK.admin = await login("admin"); TOK.trainer = await login("trainer").catch(() => TOK.admin);
  const ID = await ids();
  const states = buildStates(ID);
  const browser = await chromium.launch();
  const jobs = [];
  for (const s of states) for (const vp of VPS) jobs.push({ s, vp });
  const results = []; let next = 0;
  const shotW = new Set([360, 768, 1440]);
  const worker = async () => {
    while (next < jobs.length) {
      const { s, vp } = jobs[next++];
      const shot = !!SHOTS && shotW.has(vp.w);
      const axe = AXE && vp.w === 360;
      results.push(await runState(browser, vp, s, "light", { shot, axe }));
      if (shot || axe) results.push({ ...(await runState(browser, vp, s, "dark", { shot, axe, noKeyboard: true })), darkOnly: true });
      process.stderr.write(".");
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));
  await browser.close();
  process.stderr.write("\n");

  const main = results.filter((r) => !r.darkOnly);
  const byState = new Map();
  for (const r of main) { if (!byState.has(r.state)) byState.set(r.state, {}); byState.get(r.state)[r.vp] = r; }
  const vpIds = VPS.map((v) => v.id);
  const pad = (s, n) => String(s).padEnd(n);
  console.log("\n" + pad("state", 26) + vpIds.map((v) => pad(v, 10)).join(""));
  let total = 0, failed = 0, na = 0;
  for (const [id, m] of [...byState].sort((a, b) => states.findIndex((s) => s.id === a[0]) - states.findIndex((s) => s.id === b[0]))) {
    console.log(pad(id, 26) + vpIds.map((v) => { const r = m[v]; if (!r) return pad("-", 10); if (r.na) { na++; return pad("n/a", 10); } total++; if (r.fails.length) { failed++; return pad("FAIL", 10); } return pad("ok", 10); }).join(""));
  }
  console.log(`\n${total - failed}/${total} state x viewport combinations pass (${failed} fail, ${na} n/a)`);
  const detail = main.filter((r) => r.fails.length);
  if (detail.length) {
    console.log("\nFAILURES (grouped)");
    const seen = new Map();
    for (const r of detail) for (const f of r.fails) { const k = r.state + " :: " + f.replace(/\d+/g, "#"); if (!seen.has(k)) seen.set(k, { r, f, vps: [] }); seen.get(k).vps.push(r.vp.split("x")[0]); }
    for (const { r, f, vps } of seen.values()) console.log(`- ${r.state} [${vps.join(",")}] ${f}`);
  }
  let axeBad = 0;
  if (AXE) {
    const ax = results.filter((r) => r.axe);
    const bad = ax.filter((r) => r.axe.length); axeBad = bad.length;
    console.log(`\naxe-core @360 (light+dark): ${ax.length} runs, ${bad.length} with violations`);
    for (const r of bad) console.log(`- ${r.state} ${r.theme}: ${r.axe.map((v) => `${v.id}(${v.impact},${v.n}) ${v.ex}`).join(" | ")}`);
  }
  const smalls = main.filter((r) => r.stats?.small);
  if (smalls.length) {
    console.log(`\n(info) non-primary touch targets between 24-44px: ${smalls.reduce((a, r) => a + r.stats.small, 0)} across ${smalls.length} runs (secondary controls; the hard limit is 24px)`);
    const freq = new Map();
    for (const r of smalls) for (const e of r.stats.smallEx) { const k = e.replace(/ \d+x\d+$/, ""); freq.set(k, (freq.get(k) || 0) + 1); }
    for (const [k, n] of [...freq].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`    ${n}x ${k}`);
  }
  if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify({ base: BASE, total, failed, results }, null, 1));
  process.exit(failed || axeBad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
