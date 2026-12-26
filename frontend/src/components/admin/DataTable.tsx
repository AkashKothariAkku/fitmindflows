"use client";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Columns3, X } from "lucide-react";
import type { Column } from "@/lib/admin/resources";
import { Row, mediaUrl } from "@/lib/admin/api";
import { Badge, Checkbox, Dropdown, EmptyState, Skeleton } from "./ui";
import { fdate, fdt, getPath, inr } from "@/lib/admin/util";

export function cellValue(row: Row, key: string): unknown {
  for (const k of key.split("|")) { const v = getPath(row, k); if (v !== undefined && v !== null && v !== "") return v; }
  return null;
}
export function Cell({ col, row }: { col: Column; row: Row }) {
  const v = cellValue(row, col.key);
  if (v === null) return <span className="a-muted">-</span>;
  switch (col.kind) {
    case "badge": return <Badge>{String(v)}</Badge>;
    case "bool": return v ? <Check size={15} className="text-green-500" aria-label="yes" /> : <X size={15} className="a-muted" aria-label="no" />;
    case "image": // eslint-disable-next-line @next/next/no-img-element
      return <img src={mediaUrl(String(v))} alt="" loading="lazy" className="h-9 w-9 rounded-md object-cover" />;
    case "date": return <>{fdate(String(v))}</>;
    case "datetime": return <>{fdt(String(v))}</>;
    case "money": return <>{inr(v)}</>;
    case "count": return <>{Array.isArray(v) ? v.length : String(v)}</>;
    case "time": return <>{String(v).slice(0, 5)}</>;
    case "weekday": return <>{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][Number(v)] ?? String(v)}</>;
    default: return <span className="line-clamp-2">{typeof v === "object" ? JSON.stringify(v) : String(v)}</span>;
  }
}

export function DataTable({ id, columns, rows, loading, sort, onSort, selected, onSelect, onRowClick, rowActions, empty, allIds }: {
  id: string; columns: Column[]; rows: Row[]; loading?: boolean; sort?: string; onSort?: (s: string) => void;
  selected?: Set<string>; onSelect?: (s: Set<string>) => void; onRowClick?: (r: Row) => void; rowActions?: (r: Row) => React.ReactNode; empty?: React.ReactNode; allIds?: string[];
}) {
  const storageKey = `fmf_cols_${id}`;
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(columns.filter((c) => c.hidden).map((c) => c.key)));
  useEffect(() => { try { const s = localStorage.getItem(storageKey); if (s) setHidden(new Set(JSON.parse(s))); } catch { /* ignore */ } }, [storageKey]);
  const toggleCol = (k: string) => { const n = new Set(hidden); if (n.has(k)) n.delete(k); else n.add(k); setHidden(n); try { localStorage.setItem(storageKey, JSON.stringify([...n])); } catch { /* ignore */ } };
  // relation-name columns only appear when the API actually returns them
  const has = (c: Column) => !c.optional || rows.some((r) => c.key.split("|").some((k) => getPath(r, k) !== undefined));
  const avail = columns.filter(has);
  const vis = avail.filter((c) => !hidden.has(c.key));
  const firstIdx = vis.findIndex((c) => c.label && c.kind !== "image" && c.kind !== "bool");
  const ids = rows.map((r) => r.id as string);
  const allSel = !!selected && ids.length > 0 && ids.every((i) => selected.has(i));
  const someSel = !!selected && ids.some((i) => selected.has(i));
  const toggleAll = () => { if (!selected || !onSelect) return; const n = new Set(selected); if (allSel) ids.forEach((i) => n.delete(i)); else ids.forEach((i) => n.add(i)); onSelect(n); };
  const toggleOne = (i: string) => { if (!selected || !onSelect) return; const n = new Set(selected); if (n.has(i)) n.delete(i); else n.add(i); onSelect(n); };
  void allIds;
  const sortKeyOf = (c: Column) => c.sortKey ?? c.key.split("|")[0];
  const curKey = sort?.replace(/^-/, "");
  const desc = sort?.startsWith("-");

  return (
    <div>
      <div className="a-table-tools">
        {onSelect && rows.length > 0 && <Checkbox checked={allSel} indeterminate={!allSel && someSel} onChange={toggleAll} label="Select all" />}
        <span className="flex-1" />
        {onSort && vis.some((c) => c.sortable) && (
          <label className="flex items-center gap-1.5"><span className="a-muted text-[12px]">Sort</span>
            <select aria-label="Sort by" className="a-input !w-auto" value={sort ?? ""} onChange={(e) => onSort(e.target.value)}>
              {(!sort || !vis.some((c) => sortKeyOf(c) === sort.replace(/^-/, ""))) && <option value={sort ?? ""}>{sort ? "Current order" : "Default"}</option>}
              {vis.filter((c) => c.sortable).flatMap((c) => { const k = sortKeyOf(c); return [<option key={k} value={k}>{c.label} (A-Z)</option>, <option key={"-" + k} value={"-" + k}>{c.label} (Z-A)</option>]; })}
            </select></label>)}
        <Dropdown ariaLabel="Choose columns (list view)" label={<Columns3 size={13} />}><p className="a-muted px-2 pb-1 text-[11px] font-semibold uppercase">Columns</p>{avail.map((c) => <div key={c.key} className="px-2 py-1"><Checkbox checked={!hidden.has(c.key)} onChange={() => toggleCol(c.key)} label={c.label || c.key} /></div>)}</Dropdown>
      </div>
      <div className="a-scroll a-hscroll" tabIndex={0} role="region" aria-label={`${id} table, scroll sideways for more columns`}>
        <table className="a-table a-stack">
          <thead><tr>
            {onSelect && <th className="w-9" scope="col"><Checkbox checked={allSel} indeterminate={!allSel && someSel} onChange={toggleAll} label="Select all rows" hideLabel /></th>}
            {vis.map((c) => {
              const sk = sortKeyOf(c); const on = curKey === sk;
              return <th key={c.key} scope="col" aria-sort={on ? (desc ? "descending" : "ascending") : undefined}>
                {c.sortable && onSort ? <button type="button" className="inline-flex items-center gap-1 uppercase" onClick={() => onSort(on && !desc ? `-${sk}` : sk)}>{c.label}{on ? (desc ? <ArrowDown size={12} /> : <ArrowUp size={12} />) : <ArrowUpDown size={11} className="opacity-40" />}</button> : c.label}
              </th>;
            })}
            <th className="w-10 text-right" scope="col"><Dropdown ariaLabel="Choose columns" label={<Columns3 size={13} />}><p className="a-muted px-2 pb-1 text-[11px] font-semibold uppercase">Columns</p>{avail.map((c) => <div key={c.key} className="px-2 py-1"><Checkbox checked={!hidden.has(c.key)} onChange={() => toggleCol(c.key)} label={c.label || c.key} /></div>)}</Dropdown></th>
          </tr></thead>
          <tbody>
            {loading ? Array.from({ length: 8 }).map((_, i) => <tr key={i}><td colSpan={vis.length + 2}><Skeleton className="h-6 w-full" /></td></tr>)
              : rows.map((r) => (
                <tr key={r.id} className={onRowClick ? "cursor-pointer" : ""} onClick={() => onRowClick?.(r)} {...(onRowClick ? { tabIndex: 0, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" && e.target === e.currentTarget) onRowClick(r); } } : {})}>
                  {onSelect && <td data-select onClick={(e) => e.stopPropagation()}><Checkbox checked={!!selected?.has(r.id)} onChange={() => toggleOne(r.id)} label="Select row" hideLabel /></td>}
                  {vis.map((c, ci) => <td key={c.key} data-label={c.label} {...(ci === firstIdx ? { "data-first": "" } : {})}><Cell col={c} row={r} /></td>)}
                  <td className="text-right" data-actions onClick={(e) => e.stopPropagation()}>{rowActions?.(r)}</td>
                </tr>))}
          </tbody>
        </table>
      </div>
      {!loading && rows.length === 0 && (empty ?? <EmptyState title="No records found" hint="Try adjusting the search or filters." />)}
    </div>
  );
}

export function Pagination({ page, pageSize, total, onPage, onPageSize }: { page: number; pageSize: number; total: number; onPage: (p: number) => void; onPageSize?: (n: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="a-bt flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[12.5px]">
      <span className="a-muted" aria-live="polite">{from}-{to} of {total.toLocaleString("en-IN")}</span>
      <div className="flex flex-wrap items-center gap-2">
        {onPageSize && <select aria-label="Rows per page" className="a-input !w-auto !py-1" value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))}>{[10, 20, 50, 100].map((n) => <option key={n} value={n}>{n} / page</option>)}</select>}
        <button className="a-btn a-btn-sm" disabled={page <= 1} onClick={() => onPage(1)} aria-label="First page">«</button>
        <button className="a-btn a-btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">Prev</button>
        <span>{page} / {pages}</span>
        <button className="a-btn a-btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">Next</button>
        <button className="a-btn a-btn-sm" disabled={page >= pages} onClick={() => onPage(pages)} aria-label="Last page">»</button>
      </div>
    </div>
  );
}
