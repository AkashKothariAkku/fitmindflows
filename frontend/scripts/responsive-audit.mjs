#!/usr/bin/env node
/**
 * Responsive audit for the public site + auth + account surfaces.
 *
 * What it does
 * ------------
 * For every route in ROUTES, at every viewport in VIEWPORTS, it loads the page in a real Chromium (via the
 * `playwright` devDependency) with mobile emulation (isMobile/hasTouch) turned on for phone/tablet sizes, and runs
 * a set of in-page assertions:
 *   - no horizontal scroll (document.scrollWidth <= innerWidth)
 *   - no element visibly overflowing the viewport's right edge
 *   - tap targets (links/buttons) >= 44x44 (24x24 hard-fail floor, matching WCAG 2.5.8 AA / 2.5.5 AAA)
 *   - no rendered text smaller than 12px
 *   - <img> elements not stretched/squashed out of their intrinsic aspect ratio (object-fit cover/contain excluded)
 *   - header / mobile drawer / account bottom bar / WhatsApp button / cookie banner do not overlap each other
 *   - form inputs are >= 16px font-size (stops iOS Safari auto-zooming the page on focus)
 *   - the mobile bottom action bar carries a safe-area inset (the `.pb-safe` utility / env(safe-area-inset-bottom))
 *
 * It also screenshots every route at 360, 768 and 1440 (both themes) into scripts/audit-shots/ for a manual visual
 * pass (cramped text, ugly wrapping, cut-off carousels, unusable mega-menu, etc. still need a human/LLM eye).
 *
 * Usage
 * -----
 *   node scripts/responsive-audit.mjs                     # audit + screenshot everything against localhost:3100
 *   BASE_URL=http://localhost:3100 node scripts/responsive-audit.mjs
 *   node scripts/responsive-audit.mjs --no-shots           # skip screenshots (faster, checks only)
 *   node scripts/responsive-audit.mjs --routes=/,/locations
 *   node scripts/responsive-audit.mjs --json report.json   # also write the full machine-readable report
 *
 * Auth: to include /account/* it logs in once via POST {API_URL}/auth/login with DEMO_EMAIL/DEMO_PASSWORD
 * (defaults to the seeded demo member) and injects the resulting tokens into localStorage + the `fmf_session`
 * marker cookie before visiting account pages. If login fails, /account/* routes are skipped (reported as SKIP,
 * not FAIL) so the rest of the audit still runs.
 */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_URL = process.env.BASE_URL || "http://localhost:3100";
const API_URL = process.env.API_URL || "http://localhost:8000/api/v1";
const DEMO_EMAIL = process.env.DEMO_EMAIL || "member@fitmindflows.com";
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "Demo@12345";
const SHOTS_DIR = path.join(__dirname, "audit-shots");

const args = process.argv.slice(2);
const noShots = args.includes("--no-shots");
const jsonArgIdx = args.indexOf("--json");
const jsonOut = jsonArgIdx >= 0 ? args[jsonArgIdx + 1] : null;
const routesArg = args.find((a) => a.startsWith("--routes="));

/** One entry per PAGE TYPE (not every slug — dynamic detail pages are represented by one example each). */
const ROUTES = (routesArg ? routesArg.slice("--routes=".length).split(",") : [
  "/", "/locations", "/locations/jaisinghpura-khor", "/programs", "/programs/personal-training", "/memberships",
  "/classes", "/trainers", "/trainers/akash-kothari", "/blog", "/blog/choosing-a-gym-membership-in-jaipur-9-things-to-check",
  "/blog/category/gym-guides", "/about", "/contact", "/corporate", "/franchise", "/free-trial", "/gallery", "/faq",
  "/careers", "/careers/fitness-coach-jaipur", "/gym-in/jaisinghpura-khor-hq", "/search", "/tools", "/tools/bmi-calculator",
  "/tools/calorie-calculator", "/privacy", "/login", "/signup", "/forgot-password", "/otp", "/reset-password", "/nope",
  "/account", "/account/membership", "/account/classes", "/account/attendance", "/account/progress", "/account/plans",
  "/account/payments", "/account/notifications", "/account/profile", "/account/checkout", "/account/referrals",
]);

/** width x height, plus whether it should emulate a touch mobile/tablet device. */
const VIEWPORTS = [
  { name: "320x568", width: 320, height: 568, mobile: true },
  { name: "360x740", width: 360, height: 740, mobile: true },
  { name: "390x844", width: 390, height: 844, mobile: true },
  { name: "414x896", width: 414, height: 896, mobile: true },
  { name: "768x1024", width: 768, height: 1024, mobile: true },
  { name: "820x1180", width: 820, height: 1180, mobile: true },
  { name: "1024x768", width: 1024, height: 768, mobile: false },
  { name: "1280x800", width: 1280, height: 800, mobile: false },
  { name: "1440x900", width: 1440, height: 900, mobile: false },
  { name: "1920x1080", width: 1920, height: 1080, mobile: false },
  { name: "844x390-landscape", width: 844, height: 390, mobile: true },
];
const SHOT_WIDTHS = new Set([360, 768, 1440]);

/** Runs in the page: returns { checks: [{id, ok, detail}], counts }. Kept as one function so it can be `.evaluate()`d. */
function runChecks() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const out = [];
  const visible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };

  // 1. horizontal scroll
  const sw = document.documentElement.scrollWidth;
  out.push({ id: "no-horizontal-scroll", ok: sw <= vw + 1, detail: `scrollWidth=${sw} innerWidth=${vw}` });

  // 2. elements overflowing the right edge (skip decorative/off-canvas/aria-hidden and anything with horizontal
  //    overflow explicitly allowed, e.g. horizontally scrollable strips carrying `no-scrollbar`/overflow-x-auto)
  const overflowers = [];
  for (const el of document.body.querySelectorAll("*")) {
    if (el.closest("[aria-hidden='true']")) continue;
    if (el.closest(".no-scrollbar, [class*='overflow-x-auto'], [class*='overflow-x-scroll']")) continue;
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right > vw + 2 && r.width < vw * 3) { // r.width check excludes intentionally-huge full-bleed backgrounds
      overflowers.push(`${el.tagName.toLowerCase()}${el.className ? "." + String(el.className).split(" ")[0] : ""} right=${Math.round(r.right)}`);
    }
  }
  out.push({ id: "no-right-edge-overflow", ok: overflowers.length === 0, detail: overflowers.slice(0, 6).join(", ") });

  // 3. tap targets. A checkbox/radio's *effective* target is its whole wrapping <label> (native click-through), so
  // that's measured instead of the small input box itself when one wraps it.
  const small = [];
  for (const el of document.querySelectorAll("a[href], button, input[type=submit], input[type=checkbox], input[type=radio], select, [role=button]")) {
    if (!visible(el)) continue;
    if (el.closest("[aria-hidden='true']")) continue;
    const isCheckish = el.tagName === "INPUT" && ["checkbox", "radio"].includes(el.type);
    const target = (isCheckish && el.closest("label")) || el;
    const r = target.getBoundingClientRect();
    const min = Math.min(r.width, r.height);
    if (min > 0 && min < 24) small.push(`${el.tagName.toLowerCase()}"${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 20)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  out.push({ id: "tap-targets-24px-floor", ok: small.length === 0, detail: small.slice(0, 6).join(", ") });

  // 4. minimum text size
  const tiny = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.textContent || "").trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
  let node;
  while ((node = walker.nextNode())) {
    const el = node.parentElement;
    if (!el || !visible(el)) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 12) tiny.push(`"${node.textContent.trim().slice(0, 24)}" ${size}px`);
  }
  out.push({ id: "min-text-12px", ok: tiny.length === 0, detail: [...new Set(tiny)].slice(0, 6).join(", ") });

  // 5. distorted images (skip object-fit cover/contain, which intentionally crop/pad)
  const distorted = [];
  for (const img of document.querySelectorAll("img")) {
    if (!visible(img) || !img.naturalWidth || !img.naturalHeight) continue;
    const fit = getComputedStyle(img).objectFit;
    if (fit === "cover" || fit === "contain") continue;
    const r = img.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    const natural = img.naturalWidth / img.naturalHeight;
    const rendered = r.width / r.height;
    if (Math.abs(natural - rendered) / natural > 0.15) distorted.push(`${img.src.slice(-40)} natural=${natural.toFixed(2)} rendered=${rendered.toFixed(2)}`);
  }
  out.push({ id: "images-not-distorted", ok: distorted.length === 0, detail: distorted.slice(0, 6).join(", ") });

  // 6. sticky/fixed chrome overlap: header, mobile drawer, account bottom nav, floating WhatsApp button, cookie banner
  const rectOf = (sel) => { const el = document.querySelector(sel); if (!el || !visible(el)) return null; return { el, r: el.getBoundingClientRect() }; };
  const overlap = (a, b) => a && b && !(a.r.right <= b.r.left || a.r.left >= b.r.right || a.r.bottom <= b.r.top || a.r.top >= b.r.bottom);
  const header = rectOf("header");
  const bottomBar = rectOf("nav[aria-label='Quick actions'], nav[aria-label='Account quick']");
  const whatsapp = rectOf("a[aria-label='Chat with us on WhatsApp']");
  const cookie = rectOf("[role=dialog][aria-label='Cookie consent']");
  const overlaps = [];
  if (overlap(whatsapp, bottomBar)) overlaps.push("WhatsApp button / bottom action bar");
  if (overlap(whatsapp, cookie)) overlaps.push("WhatsApp button / cookie banner");
  if (overlap(cookie, bottomBar)) overlaps.push("cookie banner / bottom action bar");
  if (header && bottomBar && header.r.top === 0 && bottomBar.r.bottom >= vh - 1 && header.r.bottom > vh) overlaps.push("header taller than viewport (would cover bottom bar)");
  out.push({ id: "chrome-no-overlap", ok: overlaps.length === 0, detail: overlaps.join(", ") });

  // 7. inputs >= 16px (avoids iOS Safari zoom-on-focus)
  const smallInputs = [];
  for (const el of document.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea, select")) {
    if (!visible(el)) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 16) smallInputs.push(`${el.tagName.toLowerCase()}[name=${el.name || el.id || "?"}] ${size}px`);
  }
  out.push({ id: "inputs-16px-min", ok: smallInputs.length === 0, detail: smallInputs.slice(0, 6).join(", ") });

  // 8. mobile bottom bar carries a safe-area inset
  const bar = document.querySelector("nav[aria-label='Quick actions'], nav[aria-label='Account quick']");
  let safeArea = true, safeAreaDetail = "n/a (no bottom bar on this page/viewport)";
  if (bar && visible(bar)) {
    const pb = getComputedStyle(bar).paddingBottom;
    safeArea = bar.className.includes("pb-safe") || pb.includes("env(");
    safeAreaDetail = `class="${bar.className}" padding-bottom=${pb}`;
  }
  out.push({ id: "bottom-bar-safe-area", ok: safeArea, detail: safeAreaDetail });

  return out;
}

/**
 * The API's CORS allow-list only includes the production origin (:3000), not this test server's :3100, so any
 * client-side fetch (useMe, plan lists, coupon checks, lead forms, ...) made straight from the browser to
 * `${API_URL}` would otherwise fail silently and leave pages stuck mid-loading. Proxy those requests through
 * Node instead, adding permissive CORS headers to the response, so the audited pages render exactly as they
 * would once BASE_URL and API_URL share an origin in production.
 */
async function installCorsShim(ctx) {
  const headers = {
    "access-control-allow-origin": BASE_URL, "access-control-allow-credentials": "true",
    "access-control-allow-headers": "authorization,content-type,accept", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
  };
  await ctx.route(`${API_URL}/**`, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const body = req.postDataBuffer();
    const fwd = {};
    for (const [k, v] of Object.entries(req.headers())) if (!["host", "origin", "referer", "content-length"].includes(k)) fwd[k] = v;
    const r = await fetch(req.url(), { method: req.method(), headers: fwd, body: body && req.method() !== "GET" ? body : undefined });
    const buf = Buffer.from(await r.arrayBuffer());
    const rh = {};
    r.headers.forEach((v, k) => { if (!["content-encoding", "content-length", "transfer-encoding"].includes(k)) rh[k] = v; });
    await route.fulfill({ status: r.status, headers: { ...rh, ...headers }, body: buf });
  });
}

async function loginAndGetStorage(request) {
  try {
    const res = await request.post(`${API_URL}/auth/login`, { data: { email: DEMO_EMAIL, password: DEMO_PASSWORD } });
    if (!res.ok()) return null;
    const j = await res.json();
    return j.access_token ? j : null;
  } catch { return null; }
}

async function main() {
  if (!noShots) mkdirSync(SHOTS_DIR, { recursive: true });
  const browser = await chromium.launch({ args: ["--disable-web-security"] });
  const apiCtx = await browser.newContext();
  const auth = await loginAndGetStorage(apiCtx.request);
  await apiCtx.close();
  if (!auth) console.log(`! Could not log in as ${DEMO_EMAIL} against ${API_URL} — /account/* routes will be SKIPped.\n`);

  const results = []; // {route, viewport, theme, checks}
  const failuresByRoute = new Map();

  for (const route of ROUTES) {
    const isAccount = route.startsWith("/account");
    if (isAccount && !auth) { failuresByRoute.set(route, "SKIP (no session)"); continue; }
    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        isMobile: vp.mobile, hasTouch: vp.mobile,
        deviceScaleFactor: vp.mobile ? 2 : 1,
      });
      await installCorsShim(ctx);
      if (isAccount) {
        await ctx.addInitScript(([at, rt]) => { try { localStorage.setItem("fmf_at", at); if (rt) localStorage.setItem("fmf_rt", rt); } catch {} }, [auth.access_token, auth.refresh_token]);
        await ctx.addCookies([{ name: "fmf_session", value: "1", url: BASE_URL }]);
      }
      const page = await ctx.newPage();
      try {
        await page.goto(BASE_URL + route, { waitUntil: "networkidle", timeout: 30000 });
        await page.waitForTimeout(250); // let CSS animations / reveal-on-scroll settle
        const checks = await page.evaluate(runChecks);
        results.push({ route, viewport: vp.name, checks });
        const bad = checks.filter((c) => !c.ok);
        if (bad.length) {
          const key = route;
          const list = failuresByRoute.get(key) || [];
          list.push(`[${vp.name}] ${bad.map((c) => c.id).join(", ")}`);
          failuresByRoute.set(key, list);
        }
        if (!noShots && SHOT_WIDTHS.has(vp.width) && !vp.name.includes("landscape")) {
          const safe = route === "/" ? "home" : route.replace(/^\//, "").replace(/\//g, "_");
          for (const theme of ["dark", "light"]) {
            await page.evaluate((t) => { document.documentElement.setAttribute("data-site-theme", t); }, theme);
            await page.waitForTimeout(120);
            await page.screenshot({ path: path.join(SHOTS_DIR, `${safe}__${vp.width}__${theme}.png`), fullPage: true });
          }
        }
      } catch (e) {
        results.push({ route, viewport: vp.name, checks: [{ id: "page-error", ok: false, detail: String(e).slice(0, 200) }] });
        const list = failuresByRoute.get(route) || [];
        list.push(`[${vp.name}] page-error: ${String(e).slice(0, 120)}`);
        failuresByRoute.set(route, list);
      } finally {
        await ctx.close();
      }
    }
    const status = failuresByRoute.has(route) ? (String(failuresByRoute.get(route)).startsWith("SKIP") ? "SKIP" : "FAIL") : "PASS";
    console.log(`${status.padEnd(4)} ${route}`);
  }

  console.log("\n=== Failures by route ===");
  for (const [route, list] of failuresByRoute) {
    if (typeof list === "string") { console.log(`\n${route}: ${list}`); continue; }
    console.log(`\n${route}:`);
    for (const l of list) console.log(`  ${l}`);
  }
  const totalChecks = results.reduce((n, r) => n + r.checks.length, 0);
  const totalFail = results.reduce((n, r) => n + r.checks.filter((c) => !c.ok).length, 0);
  console.log(`\n${results.length} route×viewport combinations, ${totalChecks} checks, ${totalFail} failing.`);
  if (!noShots) console.log(`Screenshots written to ${SHOTS_DIR}`);

  if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ base: BASE_URL, routes: ROUTES, viewports: VIEWPORTS.map((v) => v.name), results }, null, 1));
  await browser.close();
  process.exitCode = totalFail > 0 ? 1 : 0;
}

main();
