"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { Download, Pencil, Plus, Search, Trash2, ToggleLeft, ToggleRight, Copy } from "lucide-react";
import { api, asPaged, downloadCsv, Row } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import type { ResourceConfig } from "@/lib/admin/resources";
import { Button, Card, ConfirmDialog, Drawer, IconButton, Input, PageHeader, Select, Skeleton, useToast } from "./ui";
import { DataTable, Pagination } from "./DataTable";
import { FormFields, initValues, serialize, validate } from "./fields";
import { Forbidden } from "./Shell";

export function ResourceForm({ cfg, id, initial, onDone, onClose }: { cfg: ResourceConfig; id?: string; initial?: Row | null; onDone: () => void; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const isEdit = !!id;
  const full = useQuery({ queryKey: [cfg.key, "one", id], enabled: isEdit, queryFn: () => api.get(`/admin/${cfg.key}/${id}`), staleTime: 0 });
  const base = isEdit ? full.data ?? null : initial ?? null;
  const [values, setValues] = useState<Row | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => { if (!isEdit || full.data) setValues(initValues(cfg.fields, base)); }, [isEdit, full.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useMutation({
    mutationFn: (body: Row) => (isEdit ? api.patch(`/admin/${cfg.key}/${id}`, body) : api.post(`/admin/${cfg.key}`, body)),
    onSuccess: () => { toast.ok(`${cfg.singular} ${isEdit ? "updated" : "created"} - live site refreshed`); void qc.invalidateQueries({ queryKey: [cfg.key] }); void qc.invalidateQueries({ queryKey: ["rel"] }); onDone(); },
    onError: (e: Error) => toast.err(e.message),
  });
  const submit = () => {
    if (!values) return;
    const er = validate(cfg.fields, values);
    setErrors(er);
    if (Object.keys(er).length) { toast.err("Please fix the highlighted fields"); return; }
    save.mutate(serialize(cfg.fields, values, isEdit));
  };
  return (
    <Drawer open onClose={onClose} title={isEdit ? `Edit ${cfg.singular.toLowerCase()}` : `New ${cfg.singular.toLowerCase()}`} sub={isEdit ? String(base?.[cfg.titleKey] ?? "") : undefined}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={save.isPending} onClick={submit}>{isEdit ? "Save changes" : "Create"}</Button></>}>
      {!values ? <div className="space-y-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-9" />)}</div>
        : <form onSubmit={(e) => { e.preventDefault(); submit(); }}><FormFields fields={cfg.fields} values={values} errors={errors} onChange={(k, v) => setValues((s) => ({ ...s, [k]: v }))} /></form>}
    </Drawer>
  );
}

export function ResourcePage({ cfg }: { cfg: ResourceConfig }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sort, setSort] = useState(cfg.defaultSort ?? "");
  const [filters, setFilters] = useState<Record<string, string>>({});
  // `page` is the pagination param, so a `page` column filter travels as `filter_page`
  const apiFilters = Object.fromEntries(Object.entries(filters).map(([k, v]) => [k === "page" ? "filter_page" : k, v]));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ id?: string; initial?: Row | null } | null>(null);
  const [del, setDel] = useState<string[] | null>(null);

  useEffect(() => { const t = setTimeout(() => { setDq(q); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const params = { page, page_size: pageSize, q: dq, sort, ...apiFilters };
  const list = useQuery({ queryKey: [cfg.key, "list", params], queryFn: async () => asPaged(await api.get(`/admin/${cfg.key}`, params)), placeholderData: keepPreviousData });

  const canCreate = can(`${cfg.perm}:create`) && !cfg.noCreate;
  const canUpdate = can(`${cfg.perm}:update`) && !cfg.noEdit;
  const canDelete = can(`${cfg.perm}:delete`) && !cfg.noDelete;
  const invalidate = () => { void qc.invalidateQueries({ queryKey: [cfg.key] }); setSelected(new Set()); };

  const remove = useMutation({
    mutationFn: async (ids: string[]) => { for (const i of ids) await api.del(`/admin/${cfg.key}/${i}`); },
    onSuccess: (_, ids) => { toast.ok(`${ids.length} deleted`); setDel(null); invalidate(); },
    onError: (e: Error) => { toast.err(e.message); setDel(null); },
  });
  const bulkActive = useMutation({
    mutationFn: async ({ ids, on }: { ids: string[]; on: boolean }) => { for (const i of ids) await api.patch(`/admin/${cfg.key}/${i}`, { is_active: on }); },
    onSuccess: () => { toast.ok("Updated"); invalidate(); },
    onError: (e: Error) => toast.err(e.message),
  });
  const openRow = (r: Row) => { if (cfg.editRoute) router.push(`/admin/${cfg.key}/${r.id}`); else if (canUpdate) setEditing({ id: r.id }); };
  const create = () => { if (cfg.editRoute) router.push(`/admin/${cfg.key}/new`); else setEditing({}); };
  const exportCsv = async () => { try { await downloadCsv(`/admin/export/${cfg.key}.csv`, { q: dq, sort, ...apiFilters }, `${cfg.key}.csv`); } catch (e) { toast.err((e as Error).message); } };
  const duplicate = (r: Row) => { const { id: _i, created_at: _c, updated_at: _u, ...rest } = r; void _i; void _c; void _u; setEditing({ initial: { ...rest, slug: rest.slug ? rest.slug + "-copy" : undefined } }); };

  if (!can(`${cfg.perm}:read`)) return <Forbidden required={`${cfg.perm}:read`} />;
  const d = list.data;
  const ids = [...selected];

  return (
    <div>
      <PageHeader title={cfg.label} sub={d ? `${d.total.toLocaleString("en-IN")} records` : undefined}
        actions={<>
          {can(`${cfg.perm}:read`) && <Button onClick={exportCsv}><Download size={14} />Export CSV</Button>}
          {canCreate && <Button variant="primary" onClick={create}><Plus size={14} />New {cfg.singular.toLowerCase()}</Button>}
        </>} />
      <Card>
        <div className="a-bb flex flex-wrap items-center gap-2 p-3">
          <div className="relative min-w-[200px] flex-1"><Search size={14} className="a-muted absolute left-2.5 top-2.5" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${cfg.label.toLowerCase()}...`} className="!pl-8" aria-label="Search" /></div>
          {cfg.filters?.map((f) => <Select key={f.key} aria-label={f.label} className="!w-auto" value={filters[f.key] ?? ""} placeholder={`All ${f.label.toLowerCase()}`} options={f.options} onChange={(e) => { setFilters((s) => ({ ...s, [f.key]: e.target.value })); setPage(1); }} />)}
        </div>
        {ids.length > 0 && (
          <div className="a-bb a-panel2 flex flex-wrap items-center gap-2 px-3 py-2">
            <span className="font-semibold">{ids.length} selected</span>
            {canUpdate && cfg.hasActive && <><Button size="sm" onClick={() => bulkActive.mutate({ ids, on: true })}><ToggleRight size={14} />Activate</Button><Button size="sm" onClick={() => bulkActive.mutate({ ids, on: false })}><ToggleLeft size={14} />Deactivate</Button></>}
            {canDelete && <Button size="sm" variant="danger" onClick={() => setDel(ids)}><Trash2 size={14} />Delete</Button>}
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button>
          </div>)}
        {list.error ? <div className="p-6 text-center text-red-500">{(list.error as Error).message}<div><Button className="mt-2" onClick={() => list.refetch()}>Retry</Button></div></div> : (
          <DataTable id={cfg.key} columns={cfg.columns} rows={d?.items ?? []} loading={list.isLoading} sort={sort} onSort={setSort}
            selected={canDelete || (canUpdate && cfg.hasActive) ? selected : undefined} onSelect={canDelete || (canUpdate && cfg.hasActive) ? setSelected : undefined}
            onRowClick={canUpdate ? openRow : undefined}
            rowActions={(r) => (
              <span className="inline-flex">
                {canUpdate && (cfg.editRoute ? <Link href={`/admin/${cfg.key}/${r.id}`} className="a-btn a-btn-ghost a-btn-sm !px-1.5" aria-label="Edit"><Pencil size={14} /></Link> : <IconButton label="Edit" onClick={() => setEditing({ id: r.id })}><Pencil size={14} /></IconButton>)}
                {canCreate && !cfg.editRoute && <IconButton label="Duplicate" onClick={() => duplicate(r)}><Copy size={14} /></IconButton>}
                {canDelete && <IconButton label="Delete" onClick={() => setDel([r.id])}><Trash2 size={14} className="text-red-500" /></IconButton>}
              </span>)} />)}
        {d && <Pagination page={page} pageSize={pageSize} total={d.total} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />}
      </Card>
      {editing && <ResourceForm cfg={cfg} id={editing.id} initial={editing.initial} onClose={() => setEditing(null)} onDone={() => setEditing(null)} />}
      <ConfirmDialog open={!!del} danger onClose={() => setDel(null)} loading={remove.isPending} onConfirm={() => del && remove.mutate(del)} title={`Delete ${del?.length ?? 0} ${del?.length === 1 ? cfg.singular.toLowerCase() : cfg.label.toLowerCase()}?`} message="This action cannot be undone." confirmLabel="Delete" />
    </div>
  );
}
