"use client";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, ImageIcon, Trash2, Upload, X, Search, Check } from "lucide-react";
import { api, asPaged, mediaUrl, Row } from "@/lib/admin/api";
import { Button, EmptyState, Input, Modal, Skeleton, useToast, ConfirmDialog, IconButton } from "./ui";
import { cn } from "@/lib/admin/util";
import { useMedia } from "@/lib/admin/hooks";

const sizeKb = (n?: number) => (n ? (n > 1e6 ? (n / 1e6).toFixed(1) + " MB" : Math.round(n / 1e3) + " KB") : "");

export function MediaLibrary({ onPick, canManage = true }: { onPick?: (m: Row) => void; canManage?: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState<Row | null>(null);
  const [del, setDel] = useState<Row | null>(null);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const wide = useMedia("(min-width: 1024px)", true);
  const list = useQuery({ queryKey: ["media", q, page], queryFn: async () => asPaged(await api.get("/admin/media", { q, page, page_size: 36 })) });

  const upload = useMutation({
    mutationFn: async (files: File[]) => { const out: Row[] = []; for (const f of files) out.push(await api.upload("/admin/media", f, { alt: f.name.replace(/\.[^.]+$/, "").replace(/[-_]/g, " ") })); return out; },
    onSuccess: (r) => { toast.ok(`${r.length} file(s) uploaded`); void qc.invalidateQueries({ queryKey: ["media"] }); if (onPick && r.length === 1) setSel(r[0]); },
    onError: (e: Error) => toast.err(e.message),
  });
  const saveAlt = useMutation({
    mutationFn: (m: Row) => api.patch(`/admin/media/${m.id}`, { alt: m.alt }),
    onSuccess: () => { toast.ok("Alt text saved"); void qc.invalidateQueries({ queryKey: ["media"] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  const remove = useMutation({
    mutationFn: (m: Row) => api.del(`/admin/media/${m.id}`),
    onSuccess: () => { toast.ok("Deleted"); setDel(null); setSel(null); void qc.invalidateQueries({ queryKey: ["media"] }); },
    onError: (e: Error) => toast.err(e.message),
  });

  const detail = (
    <div>
        {!sel ? <p className="a-muted py-8 text-center">Select a file to see details</p> : (
          <div className="space-y-3">
            {/^image\//.test(sel.mime ?? "image/") && // eslint-disable-next-line @next/next/no-img-element
              <img src={mediaUrl(sel.url)} alt={sel.alt ?? ""} className="a-line max-h-48 w-full rounded-lg object-contain" />}
            <div><p className="break-all font-semibold">{sel.filename}</p><p className="a-muted text-[12px]">{sel.mime} {sizeKb(sel.size)}</p></div>
            <div><label className="a-label">Alt text</label><Input value={sel.alt ?? ""} onChange={(e) => setSel({ ...sel, alt: e.target.value })} placeholder="Describe the image" />
              {canManage && <Button size="sm" className="mt-1.5" loading={saveAlt.isPending} onClick={() => saveAlt.mutate(sel)}>Save alt</Button>}</div>
            <div><label className="a-label">URL</label><div className="flex gap-1"><Input readOnly value={mediaUrl(sel.url)} /><IconButton label="Copy URL" onClick={() => { void navigator.clipboard.writeText(mediaUrl(sel.url)); toast.ok("URL copied"); }}><Copy size={14} /></IconButton></div></div>
            <div className="flex gap-2">
              {onPick && <Button variant="primary" className="flex-1" onClick={() => onPick(sel)}><Check size={14} />Use this</Button>}
              {canManage && <Button variant="danger" onClick={() => setDel(sel)}><Trash2 size={14} /></Button>}
            </div>
          </div>
        )}
    </div>
  );
  const onDrop = (e: React.DragEvent) => { e.preventDefault(); setDrag(false); const f = Array.from(e.dataTransfer.files); if (f.length) upload.mutate(f); };
  const d = list.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / 36)) : 1;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_280px]" onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}>
      <div className={cn("min-h-[300px] rounded-xl border-2 border-dashed p-3 transition-colors", drag ? "border-[var(--accent)]" : "border-transparent")}>
        <div className="mb-3 flex gap-2">
          <div className="relative flex-1"><Search size={14} className="a-muted absolute left-2.5 top-2.5" /><Input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search files..." className="!pl-8" /></div>
          {canManage && <><input ref={fileRef} type="file" accept="image/*,video/*,application/pdf" multiple hidden onChange={(e) => { const f = Array.from(e.target.files ?? []); if (f.length) upload.mutate(f); e.target.value = ""; }} />
            <Button variant="primary" loading={upload.isPending} onClick={() => fileRef.current?.click()}><Upload size={14} />Upload</Button></>}
        </div>
        {list.isLoading ? <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">{Array.from({ length: 12 }).map((_, i) => <Skeleton key={i} className="aspect-square" />)}</div>
          : list.error ? <EmptyState title="Could not load media" hint={(list.error as Error).message} />
          : !d?.items.length ? <EmptyState icon={<ImageIcon size={32} />} title="No media yet" hint="Drag files here or click Upload." />
          : <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {d.items.map((m) => (
              <button key={m.id} onClick={() => setSel(m)} onDoubleClick={() => onPick?.(m)} className={cn("a-line group relative aspect-square overflow-hidden rounded-lg", sel?.id === m.id && "ring-2 ring-[var(--accent)]")}>
                {/^image\//.test(m.mime ?? "image/") ? // eslint-disable-next-line @next/next/no-img-element
                  <img src={mediaUrl(m.url)} alt={m.alt ?? m.filename ?? ""} loading="lazy" className="h-full w-full object-cover" />
                  : <div className="a-panel2 flex h-full items-center justify-center p-2 text-center text-[11px] a-muted">{m.filename}</div>}
                {!m.alt && <span className="absolute left-1 top-1 rounded bg-red-500 px-1 text-[10px] font-bold text-white">no alt</span>}
              </button>
            ))}
          </div>}
        {d && pages > 1 && <div className="mt-3 flex items-center justify-center gap-2"><Button size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</Button><span className="a-muted">{page} / {pages}</span><Button size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button></div>}
      </div>
      {wide ? <aside className="a-card h-fit p-3 lg:sticky lg:top-2" aria-label="File details">{detail}</aside>
        : <Modal open={!!sel} onClose={() => setSel(null)} title={sel?.filename ?? "File"}>{detail}</Modal>}
      <ConfirmDialog open={!!del} danger onClose={() => setDel(null)} onConfirm={() => del && remove.mutate(del)} loading={remove.isPending} title="Delete file?" message="This cannot be undone. Pages using this file will show a broken image." confirmLabel="Delete" />
    </div>
  );
}

export function MediaPickerModal({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (m: Row) => void }) {
  return <Modal open={open} onClose={onClose} title="Media library" wide><MediaLibrary onPick={(m) => { onPick(m); onClose(); }} /></Modal>;
}

/** Single image field: URL input + library + preview. `onAlt` receives library alt text when a file is picked. */
export function ImagePicker({ value, onChange, onAlt, label }: { value?: string | null; onChange: (v: string) => void; onAlt?: (a: string) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex gap-3">
      <div className="a-line a-panel2 relative flex h-20 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg">
        {value ? // eslint-disable-next-line @next/next/no-img-element
          <img src={mediaUrl(value)} alt={label ?? "preview"} className="h-full w-full object-cover" /> : <ImageIcon size={22} className="a-muted" />}
        {value && <button type="button" aria-label="Remove image" onClick={() => onChange("")} className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white"><X size={14} /></button>}
      </div>
      <div className="flex-1 space-y-1.5">
        <Input value={value ?? ""} onChange={(e) => onChange(e.target.value)} placeholder="https://... or pick from library" />
        <Button size="sm" onClick={() => setOpen(true)}><ImageIcon size={13} />Choose from library</Button>
      </div>
      <MediaPickerModal open={open} onClose={() => setOpen(false)} onPick={(m) => { onChange(m.url); if (m.alt) onAlt?.(m.alt); }} />
    </div>
  );
}

export function GalleryPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const list = (value ?? []).map((v) => (typeof v === "string" ? v : (v as Row).url));
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {list.map((u, i) => (
          <div key={u + i} className="a-line relative h-20 w-24 overflow-hidden rounded-lg">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaUrl(u)} alt="" className="h-full w-full object-cover" />
            <button type="button" aria-label="Remove" onClick={() => onChange(list.filter((_, j) => j !== i))} className="absolute right-0.5 top-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white"><X size={14} /></button>
          </div>
        ))}
        <button type="button" onClick={() => setOpen(true)} className="a-line a-muted flex h-20 w-24 items-center justify-center rounded-lg border-dashed text-[12px] hover:bg-[var(--hover)]">+ Add</button>
      </div>
      <MediaPickerModal open={open} onClose={() => setOpen(false)} onPick={(m) => onChange([...list, m.url])} />
    </div>
  );
}
