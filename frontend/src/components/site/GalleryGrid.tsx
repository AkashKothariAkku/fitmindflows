"use client";
import Image from "next/image";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Play } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import type { GalleryItem } from "@/lib/types";

export function GalleryGrid({ items, categories = false }: { items: GalleryItem[]; categories?: boolean }) {
  const [cat, setCat] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const cats = [...new Set(items.map((i) => i.category).filter(Boolean))] as string[];
  const list = items.filter((i) => !cat || i.category === cat);
  const cur = open != null ? list[open] : null;
  return (
    <div>
      {categories && cats.length > 0 && (
        <div className="mb-6 flex flex-wrap gap-2">{["", ...cats].map((c) => <button key={c} onClick={() => setCat(c)} aria-pressed={cat === c} className={`rounded-full border px-4 py-1.5 text-sm font-semibold capitalize ${cat === c ? "border-brand bg-brand text-ink" : "border-white/15 text-white/70"}`}>{c || "All"}</button>)}</div>
      )}
      <ul className="columns-2 gap-3 sm:columns-3 lg:columns-4 [&>li]:mb-3">
        {list.map((g, i) => (
          <li key={g.id ?? g.url} className="break-inside-avoid">
            <button onClick={() => setOpen(i)} className="group relative block w-full overflow-hidden rounded-xl bg-ink-700" aria-label={`Open ${g.alt || g.caption || "photo"}`}>
              <Image src={g.url} alt={g.alt || g.caption || "FitMindFlows gym"} width={600} height={i % 3 === 0 ? 800 : 600} sizes="(max-width:640px) 50vw,(max-width:1024px) 33vw,25vw" className="h-auto w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" />
              {g.kind === "video" && <Play className="absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-paper" aria-hidden />}
            </button>
          </li>
        ))}
      </ul>
      <Modal open={open != null} onClose={() => setOpen(null)} title={cur?.caption || cur?.alt || "Gallery"} wide>
        {cur && (
          <div className="relative">
            {cur.kind === "video" ? <video src={cur.url} controls className="w-full rounded-lg" /> : <Image src={cur.url} alt={cur.alt || cur.caption || "FitMindFlows gym"} width={1400} height={1000} sizes="90vw" className="h-auto max-h-[65vh] w-full rounded-lg object-contain" />}
            <div className="mt-3 flex justify-between">
              <button onClick={() => setOpen((o) => ((o ?? 0) - 1 + list.length) % list.length)} aria-label="Previous" className="rounded-full p-2 hover:bg-white/10"><ChevronLeft /></button>
              <button onClick={() => setOpen((o) => ((o ?? 0) + 1) % list.length)} aria-label="Next" className="rounded-full p-2 hover:bg-white/10"><ChevronRight /></button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
