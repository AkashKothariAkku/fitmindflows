"use client";
import { useMemo, useState } from "react";
import { LocateFixed, Search } from "lucide-react";
import type { Branch } from "@/lib/types";
import { BranchCard } from "./Cards";

const km = (a: [number, number], b: [number, number]) => {
  const r = (x: number) => (x * Math.PI) / 180, dLat = r(b[0] - a[0]), dLng = r(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};

export function BranchFinder({ branches, compact }: { branches: Branch[]; compact?: boolean }) {
  const [q, setQ] = useState("");
  const [city, setCity] = useState("");
  const [me, setMe] = useState<[number, number] | null>(null);
  const [geoErr, setGeoErr] = useState("");
  const cities = useMemo(() => [...new Set(branches.map((b) => b.city).filter(Boolean))] as string[], [branches]);

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    let l = branches.filter((b) => (!city || b.city === city) && (!t || `${b.name} ${b.address} ${b.pincode} ${b.city}`.toLowerCase().includes(t)));
    if (me) l = [...l].sort((a, b) => (a.lat != null && b.lat != null ? km(me, [a.lat, a.lng!]) - km(me, [b.lat, b.lng!]) : 0));
    return l;
  }, [branches, q, city, me]);

  function locate() {
    setGeoErr("");
    if (!navigator.geolocation) { setGeoErr("Location is not supported by your browser."); return; }
    navigator.geolocation.getCurrentPosition((p) => setMe([p.coords.latitude, p.coords.longitude]), () => setGeoErr("We could not get your location. Search by area instead."), { timeout: 8000 });
  }
  return (
    <div>
      {branches.length > 1 && (
        <div className="mb-6 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1"><Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/60" aria-hidden />
            <label htmlFor="bf-q" className="sr-only">Search by area, pincode or name</label>
            <input id="bf-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search area, pincode or gym name" className="field h-12 rounded-full pl-11" /></div>
          {cities.length > 1 && <select aria-label="City" value={city} onChange={(e) => setCity(e.target.value)} className="field h-12 rounded-full sm:w-44 [&>option]:text-ink"><option value="">All cities</option>{cities.map((c) => <option key={c}>{c}</option>)}</select>}
          <button type="button" onClick={locate} className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-brand px-6 text-sm font-semibold text-brand hover:bg-brand hover:text-ink"><LocateFixed className="h-4 w-4" aria-hidden />Near me</button>
        </div>
      )}
      {geoErr && <p role="alert" className="mt-2 text-sm text-red-400">{geoErr}</p>}
      {me && <p className="mt-2 text-sm text-white/60">Sorted by distance from your location.</p>}
      <div className={`grid gap-5 ${branches.length === 1 ? "max-w-xl" : "sm:grid-cols-2"} ${compact || branches.length === 1 ? "" : "lg:grid-cols-3"}`}>{list.map((b, i) => <BranchCard key={b.id} b={b} priority={i === 0 && !compact} />)}</div>
      {list.length === 0 && <p className="mt-8 text-center text-white/60">No gyms match your search yet. <a href="/contact" className="text-brand underline">Tell us where you are</a>.</p>}
    </div>
  );
}
