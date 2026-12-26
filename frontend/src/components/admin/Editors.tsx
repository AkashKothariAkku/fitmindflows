"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowLeft, ArrowUp, ChevronDown, ChevronRight, Copy, Eye, Plus, Save, Trash2, ExternalLink } from "lucide-react";
import { api, mediaUrl, Row } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { BLOCK_TYPES, RESOURCES, SETTINGS_GROUPS } from "@/lib/admin/resources";
import { cn, humanize, slugify, uid, toLocalInput, fromLocalInput } from "@/lib/admin/util";
import { Badge, Button, Card, CardHeader, Dropdown, Field, IconButton, Input, Select, Skeleton, Tabs, Textarea, Toggle, useToast, PageHeader } from "./ui";
import { FieldControl, FormFields, initValues, normalizeSeo, serialize, validate } from "./fields";
import dynamic from "next/dynamic";
const RichTextEditor = dynamic(() => import("./RichText").then((m) => m.RichTextEditor), { ssr: false, loading: () => <div className="a-input" style={{ minHeight: 380 }} /> });
import { SeoPanel, SITE_HOST } from "./SeoPanel";
import { ImagePicker } from "./Media";
import { Forbidden } from "./Shell";
import { asArr } from "@/lib/admin/util";

function useDoc(resource: string, id: string) {
  return useQuery({ queryKey: [resource, "one", id], enabled: id !== "new", queryFn: () => api.get(`/admin/${resource}/${id}`), staleTime: 0 });
}
function LoadError({ error, back, label }: { error: Error; back: string; label: string }) {
  const nf = (error as { status?: number }).status === 404 || (error as { status?: number }).status === 422;
  return (
    <div className="mx-auto max-w-md py-16 text-center" role="alert">
      <h1 className="font-display text-xl font-bold">{nf ? `${label} not found` : "Could not load"}</h1>
      <p className="a-muted mt-2">{nf ? "It may have been deleted, or the address is wrong." : error.message}</p>
      <Link href={back} className="a-btn a-btn-primary mt-4 inline-flex">Back to {label.toLowerCase()}s</Link>
    </div>
  );
}
function useSave(resource: string, id: string, back: string) {
  const qc = useQueryClient(); const toast = useToast(); const router = useRouter();
  return useMutation({
    mutationFn: (body: Row) => (id === "new" ? api.post(`/admin/${resource}`, body) : api.patch(`/admin/${resource}/${id}`, body)),
    onSuccess: (r) => { toast.ok("Saved - live site will refresh shortly"); void qc.invalidateQueries({ queryKey: [resource] }); if (id === "new" && r?.id) router.replace(`${back}/${r.id}`); },
    onError: (e: Error) => toast.err(e.message),
  });
}

/* ================= Blog editor ================= */
export function BlogEditor() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const toast = useToast();
  const doc = useDoc("blog-posts", id);
  const save = useSave("blog-posts", id, "/admin/blog-posts");
  const [v, setV] = useState<Row | null>(null);
  const [tab, setTab] = useState("content");
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (id === "new") setV({ title: "", slug: "", excerpt: "", content_html: "", cover_image: "", cover_alt: "", category_id: "", tags: [], status: "draft", published_at: null, is_featured: false, seo: {} });
    else if (doc.data) setV({ ...doc.data, category_id: doc.data.category_id ?? doc.data.category?.id ?? "", seo: doc.data.seo ?? {}, tags: doc.data.tags ?? [] });
  }, [id, doc.data]);
  const need = id === "new" ? "blog:create" : "blog:update";
  if (!can(need)) return <Forbidden required={need} />;
  if (doc.error) return <LoadError error={doc.error as Error} back="/admin/blog-posts" label="Post" />;
  if (!v) return <Skeleton className="h-96" />;
  const set = (k: string, val: unknown) => { setV((s) => ({ ...s, [k]: val })); setTouched(true); };
  const words = String(v.content_html ?? "").replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
  const errors: string[] = [];
  if (!v.title) errors.push("Title is required");
  if (!v.slug) errors.push("Slug is required");
  if (v.cover_image && !v.cover_alt) errors.push("Cover image needs alt text");
  const submit = (status?: string) => {
    if (errors.length) { toast.err(errors[0]); setTab("content"); return; }
    const st = status ?? v.status;
    save.mutate({
      title: v.title, slug: v.slug, excerpt: v.excerpt || null, content_html: v.content_html, cover_image: v.cover_image || null, cover_alt: v.cover_alt || null,
      category_id: v.category_id || null, tags: v.tags, status: st, is_featured: !!v.is_featured, reading_minutes: Math.max(1, Math.round(words / 200)), seo: normalizeSeo(v.seo),
      published_at: st === "published" ? v.published_at ?? new Date().toISOString() : v.published_at ?? null,
    });
    if (status) set("status", status);
    setTouched(false);
  };
  return (
    <div className="space-y-4">
      <Link href="/admin/blog-posts" className="a-muted inline-flex items-center gap-1 hover:underline"><ArrowLeft size={14} />Blog posts</Link>
      <PageHeader title={id === "new" ? "New post" : "Edit post"} sub={`${words} words - ~${Math.max(1, Math.round(words / 200))} min read`} actions={<>
        <Badge>{v.status}</Badge>
        {v.slug && v.status === "published" && <a className="a-btn" target="_blank" rel="noreferrer" href={`${SITE_HOST}/blog/${v.slug}`}><ExternalLink size={14} />View</a>}
        <Button loading={save.isPending} onClick={() => submit()}><Save size={14} />Save{touched ? " *" : ""}</Button>
        {can("blog:update") && v.status !== "published" && <Button variant="primary" loading={save.isPending} onClick={() => submit("published")}>Publish</Button>}
      </>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "content", label: "Content" }, { id: "seo", label: "SEO & social" }]} />
      {tab === "content" ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <Card className="min-w-0 space-y-4 p-4">
            <Field label="Title" required><Input className="!py-2.5 !text-lg !font-semibold" value={v.title} onChange={(e) => { set("title", e.target.value); if (!v.slug || v.slug === slugify(v.title)) set("slug", slugify(e.target.value)); }} /></Field>
            <Field label="Slug" required help={`${SITE_HOST}/blog/${v.slug || "..."}`}><Input value={v.slug} onChange={(e) => set("slug", slugify(e.target.value))} /></Field>
            <Field label="Excerpt" help="Shown on cards and used as the fallback meta description"><Textarea rows={2} value={v.excerpt ?? ""} onChange={(e) => set("excerpt", e.target.value)} /></Field>
            <Field label="Content"><RichTextEditor value={v.content_html} onChange={(h) => set("content_html", h)} minHeight={380} /></Field>
          </Card>
          <div className="space-y-4">
            <Card className="space-y-4 p-4">
              <Field label="Status"><Select value={v.status} options={["draft", "scheduled", "published"]} onChange={(e) => set("status", e.target.value)} /></Field>
              {(v.status === "scheduled" || v.status === "published") && <Field label={v.status === "scheduled" ? "Publish at" : "Published at"}><input type="datetime-local" className="a-input" value={toLocalInput(v.published_at)} onChange={(e) => set("published_at", fromLocalInput(e.target.value))} /></Field>}
              <Field label="Category"><FieldControl f={{ name: "category_id", type: "relation", relation: { resource: "blog-categories", label: "name" } }} value={v.category_id} onChange={(x) => set("category_id", x)} all={v} /></Field>
              <Field label="Tags"><FieldControl f={{ name: "tags", type: "tags" }} value={v.tags} onChange={(x) => set("tags", x)} all={v} /></Field>
              <Toggle checked={!!v.is_featured} onChange={(x) => set("is_featured", x)} label="Featured post" />
            </Card>
            <Card className="space-y-3 p-4">
              <Field label="Cover image"><ImagePicker value={v.cover_image} onChange={(x) => set("cover_image", x)} label="Cover" /></Field>
              <Field label="Cover alt text" required={!!v.cover_image} error={v.cover_image && !v.cover_alt ? "Required for accessibility & SEO" : undefined}><Input value={v.cover_alt ?? ""} onChange={(e) => set("cover_alt", e.target.value)} placeholder="Describe the image" /></Field>
            </Card>
          </div>
        </div>
      ) : (
        <Card className="max-w-3xl p-4"><SeoPanel value={v.seo} onChange={(s) => set("seo", s)} path={`/blog/${v.slug ?? ""}`} fallbackTitle={v.title} fallbackDescription={v.excerpt ?? ""} fallbackImage={v.cover_image ?? ""} /></Card>
      )}
    </div>
  );
}

/* ================= Page builder ================= */
type Block = Row & { _k: string; type: string; id?: string };
const isEmptyVal = (v: unknown) => v === "" || v === null || v === undefined || v === false || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.values(v as Row).some((x) => x !== "" && x !== null && x !== undefined && x !== false));
const dataOf = (b: Block, nested: boolean): Row => (nested ? { ...(b.data ?? {}) } : Object.fromEntries(Object.entries(b).filter(([k]) => k !== "type" && k !== "_k")));
const summaryOf = (b: Block, nested: boolean) => { const d = dataOf(b, nested); return String(d.heading ?? d.title ?? d.text ?? d.subheading ?? "").replace(/<[^>]+>/g, "").slice(0, 70); };

function BlockPreview({ b, nested }: { b: Block; nested: boolean }) {
  const d = dataOf(b, nested);
  const label = BLOCK_TYPES[b.type]?.label ?? b.type;
  const img = d.image ?? d.poster;
  return (
    <div className="a-line a-panel2 relative overflow-hidden rounded-lg p-4" style={img ? { backgroundImage: `linear-gradient(rgba(0,0,0,.6),rgba(0,0,0,.6)),url(${mediaUrl(String(img))})`, backgroundSize: "cover", color: "#fff" } : undefined}>
      <p className="text-[10px] font-bold uppercase tracking-wider a-accent">{label}</p>
      {d.eyebrow && <p className="text-[11px] uppercase opacity-70">{String(d.eyebrow)}</p>}
      <p className={cn("font-display font-bold", b.type === "hero" ? "text-2xl" : "text-lg")}>{String(d.heading ?? "") || <span className={img ? "opacity-70" : "a-muted"}>No heading</span>}</p>
      {(d.subheading || d.text) && <p className="mt-0.5 text-[12.5px] opacity-75">{String(d.subheading ?? d.text)}</p>}
      {b.type === "richtext" && <div className="prose-a mt-1 max-h-24 overflow-hidden text-[12px]" dangerouslySetInnerHTML={{ __html: String(d.html ?? "") }} />}
      {Array.isArray(d.items) && <div className="mt-2 flex flex-wrap gap-1.5">{(d.items as Row[]).slice(0, 6).map((it, i) => <span key={i} className="a-badge">{String(it.title ?? it.label ?? it.value ?? "item")}</span>)}</div>}
      {(d.cta_label || d.button_label) && <span className="a-accent-bg mt-2 inline-block rounded px-2.5 py-1 text-[12px] font-bold">{String(d.cta_label ?? d.button_label)}</span>}
      {["programs", "plans", "trainers", "testimonials", "faq", "gallery", "branches"].includes(b.type) && <p className="mt-1 text-[11.5px] opacity-60">Dynamic list from the database{d.limit ? ` (up to ${d.limit})` : ""}</p>}
    </div>
  );
}

export function PageBuilder() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const toast = useToast();
  const doc = useDoc("pages", id);
  const save = useSave("pages", id, "/admin/pages");
  const [v, setV] = useState<Row | null>(null);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [nested, setNested] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState("blocks");
  useEffect(() => {
    if (id === "new") { setV({ title: "", slug: "", status: "draft", seo: {} }); return; }
    if (!doc.data) return;
    const bl = asArr(doc.data.blocks);
    setNested(bl.length === 0 || bl.some((b) => b.data && typeof b.data === "object"));
    setBlocks(bl.map((b) => ({ ...b, _k: uid(), type: String(b.type) })));
    setV({ ...doc.data, seo: doc.data.seo ?? {} });
  }, [id, doc.data]);
  const need = id === "new" ? "pages:create" : "pages:update";
  if (!can(need)) return <Forbidden required={need} />;
  if (doc.error) return <LoadError error={doc.error as Error} back="/admin/pages" label="Page" />;
  if (!v) return <Skeleton className="h-96" />;
  const set = (k: string, val: unknown) => setV((s) => ({ ...s, [k]: val }));
  const mv = (i: number, d: number) => setBlocks((b) => { const a = [...b]; const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; });
  const add = (type: string) => {
    const fields = BLOCK_TYPES[type].fields;
    const init = Object.fromEntries(Object.entries(initValues(fields)).filter(([k, x]) => !isEmptyVal(x) || fields.find((f) => f.name === k)?.default !== undefined));
    const nid = `${type}-${blocks.filter((x) => x.type === type).length + 1}-${uid().slice(0, 4)}`;
    const b: Block = nested ? { _k: uid(), id: nid, type, data: init } : { _k: uid(), id: nid, type, ...init };
    setBlocks((x) => [...x, b]); setOpen(b._k);
  };
  const setData = (k: string, key: string, val: unknown) => setBlocks((bs) => bs.map((b) => (b._k !== k ? b : nested ? { ...b, data: { ...(b.data ?? {}), [key]: val } } : { ...b, [key]: val })));
  const dup = (i: number) => setBlocks((b) => { const a = [...b]; a.splice(i + 1, 0, { ...JSON.parse(JSON.stringify(a[i])), _k: uid(), id: `${a[i].type}-${uid().slice(0, 4)}` }); return a; });
  const submit = (status?: string) => {
    if (!v.title || !v.slug) { toast.err("Title and slug are required"); return; }
    const out = blocks.map((b) => {
      const fields = BLOCK_TYPES[b.type]?.fields ?? [];
      const orig = dataOf(b, nested);
      const ser = serialize(fields, { ...initValues(fields), ...orig }, true);
      const clean: Row = { ...orig }; // keys the builder has no field for are preserved untouched
      for (const f of fields) { if (isEmptyVal(ser[f.name]) && !(f.name in orig)) delete clean[f.name]; else clean[f.name] = ser[f.name]; }
      return nested ? { id: b.id, type: b.type, data: clean } : { id: b.id, type: b.type, ...clean };
    });
    save.mutate({ title: v.title, slug: v.slug, status: status ?? v.status, blocks: out, seo: normalizeSeo(v.seo) });
    if (status) set("status", status);
  };
  return (
    <div className="space-y-4">
      <Link href="/admin/pages" className="a-muted inline-flex items-center gap-1 hover:underline"><ArrowLeft size={14} />Pages</Link>
      <PageHeader title={id === "new" ? "New page" : v.title || "Edit page"} sub={`/${v.slug ?? ""} - ${blocks.length} blocks`} actions={<>
        <Badge>{v.status}</Badge>
        <Button loading={save.isPending} onClick={() => submit()}><Save size={14} />Save</Button>
        {v.status !== "published" && <Button variant="primary" loading={save.isPending} onClick={() => submit("published")}>Publish</Button>}
      </>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "blocks", label: `Blocks (${blocks.length})` }, { id: "preview", label: "Preview" }, { id: "settings", label: "Page & SEO" }]} />
      {tab === "settings" && (
        <div className="grid max-w-3xl gap-4">
          <Card className="grid gap-4 p-4 sm:grid-cols-2">
            <Field label="Title" required><Input value={v.title ?? ""} onChange={(e) => { set("title", e.target.value); if (id === "new" && (!v.slug || v.slug === slugify(v.title ?? ""))) set("slug", slugify(e.target.value)); }} /></Field>
            <Field label="Slug" required help="e.g. home, about, contact"><Input value={v.slug ?? ""} onChange={(e) => set("slug", slugify(e.target.value))} /></Field>
            <Field label="Status"><Select value={v.status} options={["draft", "published"]} onChange={(e) => set("status", e.target.value)} /></Field>
          </Card>
          <Card className="p-4"><SeoPanel value={v.seo} onChange={(s) => set("seo", s)} path={v.slug === "home" ? "/" : `/${v.slug ?? ""}`} fallbackTitle={v.title} /></Card>
        </div>)}
      {tab === "preview" && <div className="mx-auto max-w-3xl space-y-3">{blocks.length ? blocks.map((b) => <BlockPreview key={b._k} b={b} nested={nested} />) : <Card className="p-8 text-center a-muted">Add blocks to see a preview</Card>}<p className="a-muted text-center text-[12px]">Wireframe preview - live sections (programs, plans...) render real data on the site.</p></div>}
      {tab === "blocks" && (
        <div className="mx-auto max-w-3xl space-y-2">
          {blocks.map((b, i) => {
            const isOpen = open === b._k; const cfg = BLOCK_TYPES[b.type];
            return (
              <Card key={b._k}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2.5">
                  <button className="flex min-h-[44px] min-w-0 flex-1 basis-full items-center gap-2 text-left sm:basis-0" onClick={() => setOpen(isOpen ? null : b._k)} aria-expanded={isOpen}>
                    {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}<span className="a-badge warn">{i + 1}</span><span className="font-semibold">{cfg?.label ?? b.type}</span><span className="a-muted line-clamp-1 min-w-0 flex-1 text-[12px]">{summaryOf(b, nested)}</span>
                  </button>
                  <span className="ml-auto flex sm:ml-0"><IconButton label="Move up" disabled={i === 0} onClick={() => mv(i, -1)}><ArrowUp size={14} /></IconButton>
                  <IconButton label="Move down" disabled={i === blocks.length - 1} onClick={() => mv(i, 1)}><ArrowDown size={14} /></IconButton>
                  <IconButton label="Duplicate" onClick={() => dup(i)}><Copy size={14} /></IconButton>
                  <IconButton label="Remove" onClick={() => { setBlocks((x) => x.filter((y) => y._k !== b._k)); toast.info("Block removed - Save to apply"); }}><Trash2 size={14} className="text-red-500" /></IconButton></span>
                </div>
                {isOpen && <div className="a-bt p-4">{cfg ? <FormFields fields={cfg.fields} values={{ ...initValues(cfg.fields), ...dataOf(b, nested) }} onChange={(key, val) => setData(b._k, key, val)} /> : <pre className="text-[12px]">{JSON.stringify(dataOf(b, nested), null, 2)}</pre>}</div>}
              </Card>);
          })}
          {!blocks.length && <Card className="p-10 text-center a-muted">No blocks yet. Add your first section below.</Card>}
          <div className="flex justify-center pt-1"><Dropdown align="left" ariaLabel="Add block" label={<><Plus size={14} />Add block</>}>{Object.entries(BLOCK_TYPES).map(([t, c]) => <button key={t} className="a-hover block w-full rounded px-2.5 py-1.5 text-left" onClick={() => add(t)}>{c.label}</button>)}</Dropdown></div>
        </div>)}
    </div>
  );
}

/* ================= Settings ================= */
/** A field named "contact/phone" is the `phone` path inside the JSON value of setting key `contact`. */
const splitName = (n: string): [string, string[]] => { const [k, ...p] = n.split("/"); return [k, p]; };
const getIn = (v: unknown, path: string[]): unknown => path.reduce((a: unknown, k) => (a && typeof a === "object" ? (a as Row)[k] : undefined), v);
const setIn = (v: unknown, path: string[], val: unknown): unknown => {
  if (!path.length) return val;
  const o: Row = v && typeof v === "object" && !Array.isArray(v) ? { ...(v as Row) } : {};
  o[path[0]] = setIn(o[path[0]], path.slice(1), val);
  return o;
};
export function SettingsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState(SETTINGS_GROUPS[0].id);
  const q = useQuery({ queryKey: ["settings"], queryFn: () => api.get<unknown>("/admin/settings", { page_size: 200 }), enabled: can("settings:read") });
  const [vals, setVals] = useState<Row>({});
  const [existing, setExisting] = useState<Set<string>>(new Set());
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!q.data) return;
    const raw = q.data as Row;
    const items: Row[] = Array.isArray(raw) ? raw : raw.items ?? [];
    const m: Row = {};
    items.forEach((i) => { m[i.key] = i.value; });
    setVals(m); setExisting(new Set(Object.keys(m))); setDirty(new Set());
  }, [q.data]);
  const saveAll = useMutation({
    mutationFn: async () => {
      for (const key of dirty) {
        const value = vals[key];
        const group = SETTINGS_GROUPS.find((g) => g.fields.some((f) => splitName(f.name)[0] === key))?.id ?? "general";
        if (existing.has(key)) await api.patch(`/admin/settings/${encodeURIComponent(key)}`, { value });
        else await api.post("/admin/settings", { key, value, group });
      }
    },
    onSuccess: () => { toast.ok("Settings saved - site cache refreshed"); void qc.invalidateQueries({ queryKey: ["settings"] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  if (!can("settings:read")) return <Forbidden required="settings:read" />;
  const known = new Set(SETTINGS_GROUPS.flatMap((g) => g.fields.map((f) => splitName(f.name)[0])));
  const otherKeys = Object.keys(vals).filter((k) => !known.has(k)).sort();
  const group = SETTINGS_GROUPS.find((g) => g.id === tab) ?? { id: "__other", label: "Other", fields: [] };
  const canSave = can("settings:update");
  const change = (name: string, x: unknown) => {
    const [key, path] = splitName(name);
    setVals((s) => ({ ...s, [key]: setIn(s[key], path, x) }));
    setDirty((d) => new Set(d).add(key));
  };
  const emptyFor = (f: (typeof group.fields)[number]) => (f.default !== undefined ? f.default : f.type === "seo" || f.type === "timings" ? {} : f.type === "stringlist" ? [] : f.type === "toggle" ? false : "");
  return (
    <div className="space-y-4">
      <PageHeader title="Settings" sub="Branding, contact details, analytics and integrations used across the whole site." actions={canSave && <Button variant="primary" disabled={!dirty.size} loading={saveAll.isPending} onClick={() => saveAll.mutate()}><Save size={14} />Save {dirty.size ? `(${dirty.size})` : ""}</Button>} />
      <Tabs value={tab} onChange={setTab} tabs={[...SETTINGS_GROUPS.map((g) => ({ id: g.id, label: g.label })), { id: "__other", label: `Other keys${otherKeys.length ? ` (${otherKeys.length})` : ""}` }]} />
      {q.isLoading ? <Skeleton className="h-64" /> : q.error ? <Card className="p-6 text-red-500">{(q.error as Error).message}</Card> : (
        <Card className="max-w-4xl p-4 sm:p-5">
          <fieldset disabled={!canSave} className="contents">
            {tab === "__other" && <div className="space-y-4">
              <p className="a-muted">Raw settings stored in the database that are not covered by the forms above. Values are JSON.</p>
              {otherKeys.map((k) => <Field key={k} label={k}><Textarea rows={typeof vals[k] === "object" ? 4 : 1} className="font-mono text-[12px]" value={typeof vals[k] === "string" ? vals[k] : JSON.stringify(vals[k], null, 2)}
                onChange={(e) => { const t = e.target.value; let v: unknown = t; try { v = JSON.parse(t); if (typeof v === "string") v = t; } catch { /* keep as string */ } setVals((s) => ({ ...s, [k]: v })); setDirty((d) => new Set(d).add(k)); }} /></Field>)}
              {!otherKeys.length && <p className="a-muted">No additional keys.</p>}
            </div>}
            <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
              {group.fields.map((f) => {
                const [key, path] = splitName(f.name);
                const cur = getIn(vals[key], path);
                const value = cur === undefined || cur === null ? emptyFor(f) : cur;
                return (
                  <div key={f.name} className={cn(!f.half && "sm:col-span-2")}>
                    {f.type === "toggle" ? <FieldControl f={f} value={value} all={vals} onChange={(x) => change(f.name, x)} />
                      : <Field label={f.label} help={f.help}><FieldControl f={f} value={value} all={vals} onChange={(x) => change(f.name, f.type === "number" ? (x === "" ? null : Number(x)) : f.type === "seo" ? normalizeSeo(x as Row) : x)} /></Field>}
                  </div>);
              })}
            </div>
          </fieldset>
        </Card>)}
    </div>
  );
}
void CardHeader; void humanize; void RESOURCES; void Eye;
