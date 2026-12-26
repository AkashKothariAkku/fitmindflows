"use client";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ChevronDown, Plus, Trash2, X, Search } from "lucide-react";
import { api, asPaged, Row } from "@/lib/admin/api";
import type { Field as FieldDef, Opt } from "@/lib/admin/resources";
import { fromLocalInput, getPath, humanize, slugify, toLocalInput, cn } from "@/lib/admin/util";
import { Button, Checkbox, Field, IconButton, Input, Select, Spinner, Textarea, Toggle } from "./ui";
import { GalleryPicker, ImagePicker } from "./Media";
import dynamic from "next/dynamic";
const RichTextEditor = dynamic(() => import("./RichText").then((m) => m.RichTextEditor), { ssr: false, loading: () => <div className="a-input" style={{ minHeight: 220 }} /> });
import { SeoPanel } from "./SeoPanel";

/* ---------- value helpers ---------- */
export function initValues(fields: FieldDef[], row?: Row | null): Row {
  const out: Row = {};
  for (const f of fields) {
    let v = row?.[f.name];
    if (v === undefined && row) {
      if (f.altKey && Array.isArray(row[f.altKey])) v = row[f.altKey].map((x: Row | string) => (typeof x === "object" ? x.id : x));
      else if (f.type === "relation" && row[f.name.replace(/_id$/, "")]?.id) v = row[f.name.replace(/_id$/, "")].id;
    }
    if (v === undefined || v === null) v = f.default ?? (["multirelation", "multiselect", "stringlist", "tags", "jsonlist", "gallery", "permissions"].includes(f.type) ? [] : f.type === "toggle" ? false : f.type === "seo" || f.type === "timings" || f.type === "link" ? {} : "");
    if (f.type === "time" && typeof v === "string") v = v.slice(0, 5);
    if (f.type === "select" && typeof v === "number") v = String(v);
    if ((f.type === "multirelation") && Array.isArray(v)) v = v.map((x: Row | string) => (typeof x === "object" ? x.id : x));
    out[f.name] = v;
  }
  return out;
}
export function normalizeSeo(s?: Row | null): Row | null {
  if (!s) return null;
  const o = { ...s };
  if (typeof o.schema_override === "string") {
    if (!o.schema_override.trim()) o.schema_override = null;
    else { try { o.schema_override = JSON.parse(o.schema_override); } catch { /* validated in UI */ } }
  }
  return o;
}
export function serialize(fields: FieldDef[], values: Row, isEdit: boolean): Row {
  const out: Row = {};
  for (const f of fields) {
    let v = values[f.name];
    if (f.type === "password" && !v) continue;
    if (f.onlyCreate && isEdit) continue;
    if (f.type === "number") v = v === "" || v == null ? null : Number(v);
    else if (f.type === "seo") v = normalizeSeo(v);
    else if (f.type === "json" && typeof v === "string") { try { v = JSON.parse(v); } catch { v = null; } }
    else if (f.type === "select") { if (v === "") v = null; else if (f.options?.every((o) => /^\d+$/.test(typeof o === "string" ? o : o.value))) v = Number(v); }
    else if (["relation", "date", "time", "datetime"].includes(f.type) && v === "") v = null;
    else if (f.type === "jsonlist" && Array.isArray(v)) v = v.map((it: Row) => it && serialize(f.itemFields ?? [], it, isEdit)).filter((it: Row) => it && Object.values(it).some((x) => x !== "" && x !== null && x !== undefined)); // drop untouched blank rows
    out[f.name] = v;
  }
  return out;
}
export function validate(fields: FieldDef[], values: Row): Record<string, string> {
  const e: Record<string, string> = {};
  for (const f of fields) {
    const v = values[f.name];
    const empty = v === "" || v == null || (Array.isArray(v) && !v.length);
    if (f.required && empty && f.type !== "toggle") e[f.name] = `${f.label ?? humanize(f.name)} is required`;
    if (f.type === "json" && typeof v === "string" && v.trim()) { try { JSON.parse(v); } catch { e[f.name] = "Invalid JSON"; } }
    if (f.type === "email" && v && !/^\S+@\S+\.\S+$/.test(v)) e[f.name] = "Invalid email";
  }
  return e;
}

/* ---------- relation pickers ---------- */
/** `filter.role` is a role *name* (e.g. "trainer"); the API filters users by `role_id`, so resolve the name first. */
async function resolveFilter(filter?: Record<string, string>) {
  if (!filter?.role) return filter;
  const { role, ...rest } = filter;
  try {
    const roles = asPaged(await api.get("/admin/roles", { page_size: 100 })).items;
    const id = roles.find((r) => r.name === role)?.id;
    return id ? { ...rest, role_id: id } : rest;
  } catch { return rest; }
}
function useRel(resource: string, filter?: Record<string, string>, q = "") {
  return useQuery({ queryKey: ["rel", resource, filter, q], staleTime: 30_000, queryFn: async () => asPaged(await api.get(`/admin/${resource}`, { page_size: 50, q, ...(await resolveFilter(filter)) })).items });
}
function useRelOne(resource: string, id?: string) {
  return useQuery({ queryKey: ["rel1", resource, id], enabled: !!id, staleTime: 60_000, queryFn: () => api.get(`/admin/${resource}/${id}`) });
}
const labelOf = (r: Row | undefined, key: string) => (r ? String(getPath(r, key) ?? r.name ?? r.title ?? r.id) : "");

function Combo({ resource, labelKey, filter, onPick, exclude, children, placeholder }: { resource: string; labelKey: string; filter?: Record<string, string>; onPick: (r: Row) => void; exclude?: string[]; children: React.ReactNode; placeholder?: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  useEffect(() => { const t = setTimeout(() => setDq(q), 250); return () => clearTimeout(t); }, [q]);
  const res = useRel(resource, filter, open ? dq : "");
  return (
    <div className="relative" data-esc-scope={open ? "" : undefined} onKeyDown={(e) => { if (open && e.key === "Escape") { e.stopPropagation(); setOpen(false); } }}>
      <div onClick={() => setOpen(!open)}>{children}</div>
      {open && <>
        <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden="true" />
        <div className="a-card absolute z-50 mt-1 w-full min-w-[240px] p-1.5">
          <div className="relative mb-1"><Search size={13} className="a-muted absolute left-2 top-2.5" /><Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder ?? "Search..."} aria-label="Search options" className="!pl-7" /></div>
          <div className="max-h-56 overflow-auto">
            {res.isLoading ? <div className="p-3 text-center"><Spinner /></div> : !res.data?.length ? <p className="a-muted p-2 text-center">No results</p>
              : res.data.filter((r) => !exclude?.includes(r.id)).map((r) => (
                <button type="button" key={r.id} className="a-hover block w-full rounded px-2 py-1.5 text-left" onClick={() => { onPick(r); setOpen(false); setQ(""); }}>{labelOf(r, labelKey)}</button>))}
          </div>
        </div></>}
    </div>
  );
}
export function RelationSelect({ resource, labelKey, filter, value, onChange }: { resource: string; labelKey: string; filter?: Record<string, string>; value?: string | null; onChange: (v: string) => void }) {
  const one = useRelOne(resource, value || undefined);
  return (
    <div className="flex gap-1">
      <div className="flex-1"><Combo resource={resource} labelKey={labelKey} filter={filter} onPick={(r) => onChange(r.id)}>
        <button type="button" className="a-input flex items-center justify-between text-left"><span className={cn("truncate", !value && "a-muted")}>{value ? (one.data ? labelOf(one.data, labelKey) : "Loading...") : "Select..."}</span><ChevronDown size={14} className="a-muted" /></button>
      </Combo></div>
      {value && <IconButton label="Clear" onClick={() => onChange("")}><X size={14} /></IconButton>}
    </div>
  );
}
function Chip({ resource, id, labelKey, onRemove }: { resource: string; id: string; labelKey: string; onRemove: () => void }) {
  const one = useRelOne(resource, id);
  return <span className="a-badge !bg-[var(--hover)] !text-[var(--fg)] gap-1 !py-1">{one.data ? labelOf(one.data, labelKey) : "…"}<button type="button" aria-label="Remove" className="a-chip-x" onClick={onRemove}><X size={12} aria-hidden="true" /></button></span>;
}
export function MultiRelation({ resource, labelKey, value, onChange }: { resource: string; labelKey: string; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1.5">{value.map((id) => <Chip key={id} resource={resource} id={id} labelKey={labelKey} onRemove={() => onChange(value.filter((x) => x !== id))} />)}</div>
      <Combo resource={resource} labelKey={labelKey} exclude={value} onPick={(r) => onChange([...value, r.id])}><Button size="sm"><Plus size={13} />Add</Button></Combo>
    </div>
  );
}

/* ---------- list editors ---------- */
function move<T>(a: T[], i: number, d: number): T[] { const b = [...a]; const j = i + d; if (j < 0 || j >= b.length) return b; [b[i], b[j]] = [b[j], b[i]]; return b; }
export function StringList({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  return (
    <div className="space-y-1.5">
      {value.map((s, i) => (
        <div key={i} className="flex gap-1">
          <Input value={s} placeholder={placeholder} aria-label={`Item ${i + 1}`} onChange={(e) => onChange(value.map((x, j) => (j === i ? e.target.value : x)))} />
          <IconButton label="Move up" onClick={() => onChange(move(value, i, -1))}><ArrowUp size={13} /></IconButton>
          <IconButton label="Move down" onClick={() => onChange(move(value, i, 1))}><ArrowDown size={13} /></IconButton>
          <IconButton label="Remove" onClick={() => onChange(value.filter((_, j) => j !== i))}><Trash2 size={13} /></IconButton>
        </div>))}
      <Button size="sm" onClick={() => onChange([...value, ""])}><Plus size={13} />Add item</Button>
    </div>
  );
}
export function TagsInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [t, setT] = useState("");
  const add = () => { const x = t.trim(); if (x && !value.includes(x)) onChange([...value, x]); setT(""); };
  return (
    <div className="a-input flex flex-wrap items-center gap-1.5 !p-1.5">
      {value.map((x) => <span key={x} className="a-badge !bg-[var(--hover)] !text-[var(--fg)] gap-1 !py-1">{x}<button type="button" aria-label={`Remove ${x}`} className="a-chip-x" onClick={() => onChange(value.filter((y) => y !== x))}><X size={12} /></button></span>)}
      <input value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } else if (e.key === "Backspace" && !t && value.length) onChange(value.slice(0, -1)); }} onBlur={add} placeholder="Type and press Enter" className="min-h-[26px] min-w-[120px] flex-1 bg-transparent py-0.5 outline-none" />
    </div>
  );
}
export function JsonList({ value, onChange, itemFields }: { value: Row[]; onChange: (v: Row[]) => void; itemFields: FieldDef[] }) {
  return (
    <div className="space-y-2">
      {value.map((it, i) => (
        <div key={i} className="a-line a-panel2 rounded-lg p-3">
          <div className="mb-2 flex items-center justify-between"><span className="a-muted text-[11px] font-semibold uppercase">#{i + 1}</span>
            <div className="flex"><IconButton label="Move up" onClick={() => onChange(move(value, i, -1))}><ArrowUp size={13} /></IconButton><IconButton label="Move down" onClick={() => onChange(move(value, i, 1))}><ArrowDown size={13} /></IconButton><IconButton label="Remove" onClick={() => onChange(value.filter((_, j) => j !== i))}><Trash2 size={13} /></IconButton></div></div>
          <FormFields fields={itemFields} values={it ?? {}} onChange={(k, v) => onChange(value.map((x, j) => (j === i ? { ...x, [k]: v } : x)))} />
        </div>))}
      <Button size="sm" onClick={() => onChange([...value, initValues(itemFields)])}><Plus size={13} />Add item</Button>
    </div>
  );
}
const DAYS: [string, string][] = [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]];
export function TimingsEditor({ value, onChange }: { value: Record<string, { open: string; close: string }[]>; onChange: (v: Row) => void }) {
  const v = value ?? {};
  const setDay = (d: string, r: { open: string; close: string }[]) => onChange({ ...v, [d]: r });
  const copyAll = () => { const first = v.mon ?? []; const o: Row = {}; DAYS.forEach(([d]) => (o[d] = first.map((x) => ({ ...x })))); onChange(o); };
  return (
    <div className="space-y-1.5">
      {DAYS.map(([d, label]) => { const ranges = v[d] ?? []; return (
        <div key={d} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg p-2 max-sm:border max-sm:border-[var(--line)] sm:p-0">
          <span className="w-24 shrink-0 font-medium">{label}</span>
          <Toggle checked={ranges.length > 0} onChange={(on) => setDay(d, on ? [{ open: "06:00", close: "22:00" }] : [])} label={ranges.length ? "" : "Closed"} ariaLabel={`${label} open`} />
          {ranges.map((r, i) => (
            <span key={i} className="flex w-full items-center gap-1 sm:w-auto">
              <input type="time" className="a-input min-w-0 flex-1 sm:!w-[7.5rem] sm:flex-none" value={r.open} onChange={(e) => setDay(d, ranges.map((x, j) => (j === i ? { ...x, open: e.target.value } : x)))} aria-label={`${label} open`} />–
              <input type="time" className="a-input min-w-0 flex-1 sm:!w-[7.5rem] sm:flex-none" value={r.close} onChange={(e) => setDay(d, ranges.map((x, j) => (j === i ? { ...x, close: e.target.value } : x)))} aria-label={`${label} close`} />
              <IconButton label="Remove range" onClick={() => setDay(d, ranges.filter((_, j) => j !== i))}><X size={13} /></IconButton>
            </span>))}
          {ranges.length > 0 && <IconButton label="Add split shift" onClick={() => setDay(d, [...ranges, { open: "16:00", close: "22:00" }])}><Plus size={13} /></IconButton>}
        </div>); })}
      <Button size="sm" onClick={copyAll}>Copy Monday to all days</Button>
    </div>
  );
}

/* ---------- permission matrix ---------- */
const ACTIONS = ["read", "create", "update", "delete", "manage"];
export function PermissionMatrix({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const cat = useQuery({ queryKey: ["perm-catalog"], staleTime: 300_000, queryFn: () => api.get<unknown>("/admin/permissions") });
  const resources = useMemo(() => {
    const c = cat.data as Row | undefined;
    const list: string[] = Array.isArray(c?.resources) ? (c!.resources as (string | Row)[]).map((x) => (typeof x === "string" ? x : x.name ?? x.resource)) : Array.isArray(c) ? (c as string[]).map((x) => x.split(":")[0]) : [];
    return Array.from(new Set(list.filter(Boolean)));
  }, [cat.data]);
  const all = value.includes("*");
  const has = (r: string, a: string) => all || value.includes(`${r}:${a}`) || (a !== "manage" && value.includes(`${r}:manage`));
  const toggle = (r: string, a: string) => {
    let v = value.filter((x) => x !== "*");
    const key = `${r}:${a}`;
    if (a === "manage") v = v.includes(key) ? v.filter((x) => x !== key) : [...v.filter((x) => !x.startsWith(r + ":")), key];
    else v = v.includes(key) ? v.filter((x) => x !== key) : [...v, key];
    onChange(v);
  };
  const rowAll = (r: string, on: boolean) => onChange([...value.filter((x) => x !== "*" && !x.startsWith(r + ":")), ...(on ? [`${r}:manage`] : [])]);
  if (cat.isLoading) return <Spinner />;
  if (cat.error) return <p className="text-red-500">Could not load permission catalog: {(cat.error as Error).message}</p>;
  return (
    <div className="space-y-2">
      <Toggle checked={all} onChange={(on) => onChange(on ? ["*"] : [])} label="Super access (*) - everything" />
      <div className="a-line a-hscroll rounded-lg" role="region" aria-label="Permission matrix, scroll sideways for more columns" tabIndex={0}>
        <table className="a-table a-sticky-first"><thead><tr><th>Resource</th>{ACTIONS.map((a) => <th key={a} className="text-center">{a}</th>)}<th className="text-center">All</th></tr></thead>
          <tbody>{resources.map((r) => (
            <tr key={r}><td className="font-medium">{humanize(r)}</td>
              {ACTIONS.map((a) => <td key={a} className="text-center"><Checkbox checked={has(r, a)} onChange={() => !all && toggle(r, a)} label={`${humanize(r)} ${a}`} hideLabel /></td>)}
              <td className="text-center"><Checkbox checked={all || value.includes(`${r}:manage`)} onChange={(on) => !all && rowAll(r, on)} label={`${humanize(r)} all actions`} hideLabel /></td></tr>))}</tbody></table>
      </div>
      <p className="a-help"><b>manage</b> implies all actions for the resource.</p>
    </div>
  );
}

/* ---------- generic field switch ---------- */
export function FieldControl({ f, value, onChange, all }: { f: FieldDef; value: unknown; onChange: (v: unknown) => void; all: Row }) {
  const v = value as never;
  const optsOf = (os?: Opt[]) => os ?? [];
  switch (f.type) {
    case "textarea": return <Textarea rows={3} value={v ?? ""} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />;
    case "richtext": return <RichTextEditor value={v} onChange={onChange} />;
    case "number": return <Input type="number" min={f.min} step={f.step ?? "any"} value={v ?? ""} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />;
    case "select": return <Select value={v ?? ""} placeholder="Select..." options={optsOf(f.options)} onChange={(e) => onChange(e.target.value)} />;
    case "multiselect": { const cur = (v ?? []) as string[]; return <div className="flex flex-wrap gap-3">{optsOf(f.options).map((o) => { const val = typeof o === "string" ? o : o.value; return <Checkbox key={val} label={typeof o === "string" ? humanize(o) : o.label} checked={cur.includes(val)} onChange={(on) => onChange(on ? [...cur, val] : cur.filter((x) => x !== val))} />; })}</div>; }
    case "relation": return <RelationSelect resource={f.relation!.resource} labelKey={f.relation!.label} filter={f.relation!.filter} value={v} onChange={onChange} />;
    case "multirelation": return <MultiRelation resource={f.relation!.resource} labelKey={f.relation!.label} value={v ?? []} onChange={onChange} />;
    case "image": return <ImagePicker value={v} onChange={onChange} label={f.label} />;
    case "gallery": return <GalleryPicker value={v ?? []} onChange={onChange} />;
    case "stringlist": return <StringList value={v ?? []} onChange={onChange} />;
    case "tags": return <TagsInput value={v ?? []} onChange={onChange} />;
    case "jsonlist": return <JsonList value={v ?? []} onChange={onChange} itemFields={f.itemFields ?? []} />;
    case "timings": return <TimingsEditor value={v ?? {}} onChange={onChange} />;
    case "datetime": return <input type="datetime-local" className="a-input" value={toLocalInput(v)} onChange={(e) => onChange(fromLocalInput(e.target.value))} />;
    case "date": return <input type="date" className="a-input" value={String(v ?? "").slice(0, 10)} onChange={(e) => onChange(e.target.value)} />;
    case "time": return <input type="time" className="a-input" value={v ?? ""} onChange={(e) => onChange(e.target.value)} />;
    case "color": { const c = String(v ?? ""); return <div className="flex gap-2"><input type="color" aria-label={`${f.label ?? humanize(f.name)} picker`} className="h-9 w-12 shrink-0 cursor-pointer rounded border border-[var(--line)] bg-transparent p-0.5" value={/^#[0-9a-f]{6}$/i.test(c) ? c : "#000000"} onChange={(e) => onChange(e.target.value)} /><Input value={c} placeholder="#f99c00" onChange={(e) => onChange(e.target.value)} /></div>; }
    case "link": { const o = (v && typeof v === "object" ? v : {}) as Row; return <div className="grid gap-2 sm:grid-cols-2"><Input aria-label={`${f.label ?? humanize(f.name)} label`} placeholder="Label" value={o.label ?? ""} onChange={(e) => onChange({ ...o, label: e.target.value })} /><Input aria-label={`${f.label ?? humanize(f.name)} URL`} placeholder="/path or https://..." value={o.href ?? ""} onChange={(e) => onChange({ ...o, href: e.target.value })} /></div>; }
    case "toggle": return <Toggle checked={!!v} onChange={onChange} label={f.label ?? humanize(f.name)} />;
    case "seo": return <SeoPanel value={v} onChange={onChange} path={all.slug ? `/${all.slug}` : "/"} fallbackTitle={all.title ?? all.name ?? ""} fallbackDescription="" />;
    case "permissions": return <PermissionMatrix value={v ?? []} onChange={onChange} />;
    case "json": return <Textarea rows={8} className="font-mono text-[12px]" value={typeof v === "string" ? v : JSON.stringify(v ?? [], null, 2)} onChange={(e) => onChange(e.target.value)} />;
    case "password": return <Input type="password" autoComplete="new-password" value={v ?? ""} onChange={(e) => onChange(e.target.value)} />;
    case "slug": return <Input value={v ?? ""} placeholder="auto-generated from title" onChange={(e) => onChange(slugify(e.target.value))} />;
    case "email": return <Input type="email" value={v ?? ""} onChange={(e) => onChange(e.target.value)} />;
    default: return <Input value={v ?? ""} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />;
  }
}

/** Renders a field schema as a responsive two-column form. Sections appear as headings. */
export function FormFields({ fields, values, onChange, errors }: { fields: FieldDef[]; values: Row; onChange: (k: string, v: unknown) => void; errors?: Record<string, string> }) {
  let lastSection = "";
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
      {fields.map((f) => {
        const sec = f.section && f.section !== lastSection ? f.section : null;
        if (f.section) lastSection = f.section;
        const wide = !f.half;
        const isToggle = f.type === "toggle";
        return (
          <div key={f.name} className={cn(wide && "sm:col-span-2")}>
            {sec && <h3 className="a-bb mb-3 mt-2 pb-1.5 font-display text-[13px] font-bold uppercase tracking-wide a-accent">{sec}</h3>}
            {isToggle ? <div className="pt-1"><FieldControl f={f} value={values[f.name]} onChange={(v) => onChange(f.name, v)} all={values} /></div>
              : <Field label={f.label ?? humanize(f.name.replace(/_id$/, "").replace(/^.*\./, ""))} required={f.required} help={f.help} error={errors?.[f.name]}>
                <FieldControl f={f} value={values[f.name]} all={values} onChange={(v) => {
                  onChange(f.name, v);
                  if (f.type === "text" && f.name !== "slug") { const sl = fields.find((x) => x.type === "slug" && x.slugFrom === f.name); if (sl && (!values[sl.name] || values[sl.name] === slugify(String(values[f.name] ?? "")))) onChange(sl.name, slugify(String(v))); }
                }} /></Field>}
          </div>
        );
      })}
    </div>
  );
}
