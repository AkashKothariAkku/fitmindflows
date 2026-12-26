"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Field, Input, Textarea, Toggle } from "./ui";
import { ImagePicker } from "./Media";
import { mediaUrl, Row } from "@/lib/admin/api";
import { cn } from "@/lib/admin/util";

export const SITE_HOST = process.env.NEXT_PUBLIC_SITE_URL ?? "https://fitmindflows.com";

function Counter({ n, max, min = 0 }: { n: number; max: number; min?: number }) {
  const bad = n > max, warn = n > 0 && n < min;
  return <span className={cn("text-[11px] font-semibold", bad ? "text-red-500" : warn ? "text-amber-500" : "a-muted")}>{n}/{max}</span>;
}
function Bar({ n, max }: { n: number; max: number }) {
  return <div className="mt-1 h-1 overflow-hidden rounded bg-[var(--line)]"><div className="h-full" style={{ width: `${Math.min(100, (n / max) * 100)}%`, background: n > max ? "#dc2626" : n > max * 0.85 ? "var(--accent)" : "#16a34a" }} /></div>;
}

/** Comma-separated keywords; keeps the raw text locally so typing "a, b" is not reformatted mid-keystroke. */
function KeywordsInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.join(", "));
  const last = useRef(value.join(","));
  useEffect(() => { const j = value.join(","); if (j !== last.current) { last.current = j; setText(value.join(", ")); } }, [value]);
  const parse = (t: string) => t.split(",").map((x) => x.trim()).filter(Boolean);
  return <Input value={text} onChange={(e) => { setText(e.target.value); const k = parse(e.target.value); last.current = k.join(","); onChange(k); }} onBlur={() => setText(parse(text).join(", "))} />;
}

export function SeoPanel({ value, onChange, path = "/", fallbackTitle = "", fallbackDescription = "", fallbackImage = "" }: {
  value?: Row | null; onChange: (v: Row) => void; path?: string; fallbackTitle?: string; fallbackDescription?: string; fallbackImage?: string;
}) {
  const v: Row = value ?? {};
  const set = (k: string, val: unknown) => onChange({ ...v, [k]: val });
  const [tab, setTab] = useState<"google" | "og">("google");
  const title = v.title || fallbackTitle;
  const desc = v.description || fallbackDescription;
  const url = v.canonical || SITE_HOST.replace(/\/$/, "") + path;
  const crumbs = url.replace(/^https?:\/\//, "").split("/").filter(Boolean);
  const og = v.og_image || fallbackImage;
  const schemaErr = useMemo(() => {
    const s = v.schema_override;
    if (!s) return "";
    if (typeof s === "object") return "";
    try { JSON.parse(s); return ""; } catch (e) { return (e as Error).message; }
  }, [v.schema_override]);
  const issues: string[] = [];
  if (!title) issues.push("Missing SEO title");
  else if (title.length > 60) issues.push("Title longer than 60 characters may be truncated");
  if (!desc) issues.push("Missing meta description");
  else if (desc.length > 160) issues.push("Description longer than 160 characters may be truncated");
  else if (desc.length < 70) issues.push("Description is short - aim for 120-160 characters");
  if (!og) issues.push("No social (Open Graph) image");
  if (v.noindex) issues.push("Page is set to noindex and will not appear in search");
  if (schemaErr) issues.push("Schema override is not valid JSON");

  return (
    <div className="space-y-4">
      <div className="a-card p-3">
        <div className="mb-2 flex gap-2 text-[12px] font-semibold">
          <button type="button" onClick={() => setTab("google")} className={cn("rounded px-2 py-1", tab === "google" && "a-accent-bg")}>Google preview</button>
          <button type="button" onClick={() => setTab("og")} className={cn("rounded px-2 py-1", tab === "og" && "a-accent-bg")}>Social preview</button>
        </div>
        {tab === "google" ? (
          <div className="rounded-lg p-3 text-left" style={{ fontFamily: "arial,sans-serif", background: "#fff", color: "#202124" }}>
            <div className="mb-1 flex items-center gap-2 text-[12px] text-[#202124]"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#f1f3f4] text-[10px] font-bold">F</span>
              <div className="min-w-0"><div className="truncate">FitMindFlows</div><div className="truncate text-[11px] text-[#4d5156]">{crumbs.join(" › ")}</div></div></div>
            <div className="truncate text-[19px] leading-6 text-[#1a0dab]">{(title || "Untitled page").slice(0, 70)}{title.length > 60 ? "…" : ""}</div>
            <div className="line-clamp-2 text-[13px] leading-[18px] text-[#4d5156]">{desc ? desc.slice(0, 165) : "No meta description. Google will pick text from the page."}</div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-[#dadde1] text-left text-[#1c1e21]" style={{ background: "#f0f2f5" }}>
            <div className="flex aspect-[1.91/1] items-center justify-center bg-[#dfe3e8]">
              {og ? // eslint-disable-next-line @next/next/no-img-element
                <img src={mediaUrl(og)} alt="Open Graph preview" className="h-full w-full object-cover" /> : <span className="text-[12px] text-[#65676b]">No OG image (1200x630 recommended)</span>}
            </div>
            <div className="p-2.5"><div className="text-[11px] uppercase text-[#65676b]">{SITE_HOST.replace(/^https?:\/\//, "")}</div><div className="truncate font-semibold">{title || "Untitled"}</div><div className="line-clamp-1 text-[13px] text-[#65676b]">{desc}</div></div>
          </div>
        )}
      </div>

      <Field label="SEO title" help={fallbackTitle && !v.title ? `Falls back to: ${fallbackTitle}` : undefined}>
        <div className="mb-1 flex justify-end"><Counter n={(v.title ?? "").length} max={60} /></div>
        <Input value={v.title ?? ""} onChange={(e) => set("title", e.target.value)} placeholder={fallbackTitle} /><Bar n={(v.title ?? "").length} max={60} />
      </Field>
      <Field label="Meta description">
        <div className="mb-1 flex justify-end"><Counter n={(v.description ?? "").length} max={160} min={70} /></div>
        <Textarea rows={3} value={v.description ?? ""} onChange={(e) => set("description", e.target.value)} placeholder={fallbackDescription} /><Bar n={(v.description ?? "").length} max={160} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Canonical URL" help="Leave empty to use the page URL"><Input value={v.canonical ?? ""} onChange={(e) => set("canonical", e.target.value)} placeholder={SITE_HOST + path} /></Field>
        <Field label="Keywords" help="Comma separated"><KeywordsInput value={v.keywords ?? []} onChange={(k) => set("keywords", k)} /></Field>
      </div>
      <Field label="Open Graph image"><ImagePicker value={v.og_image} onChange={(x) => set("og_image", x)} label="OG image" /></Field>
      <Toggle checked={!!v.noindex} onChange={(x) => set("noindex", x)} label="noindex (hide from search engines)" />
      <Field label="Schema (JSON-LD) override" error={schemaErr} help="Optional. Leave empty to use auto-generated structured data.">
        <Textarea rows={4} className="font-mono text-[12px]" value={typeof v.schema_override === "object" && v.schema_override ? JSON.stringify(v.schema_override, null, 2) : v.schema_override ?? ""} onChange={(e) => set("schema_override", e.target.value)} />
      </Field>
      <div className="a-card p-3">
        <p className="mb-1.5 text-[12px] font-semibold">SEO checklist</p>
        {issues.length === 0 ? <p className="flex items-center gap-1.5 text-green-600"><CheckCircle2 size={15} />Looks great</p>
          : <ul className="space-y-1">{issues.map((i) => <li key={i} className="flex items-start gap-1.5 text-[12.5px]"><AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-500" />{i}</li>)}</ul>}
      </div>
    </div>
  );
}
