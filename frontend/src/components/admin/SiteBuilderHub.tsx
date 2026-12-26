"use client";
import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, LayoutTemplate, Plus, Trash2 } from "lucide-react";
import { api, Row } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { asArr } from "@/lib/admin/util";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, useToast } from "./ui";
import { Forbidden } from "./Shell";

const LOCATIONS = ["header", "header_more", "footer_company", "footer_resources"];

export function SiteBuilderHub() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [locFilter, setLocFilter] = useState("all");
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<Row>({ location: "header", label: "", href: "/", sort_order: "10", badge_text: "" });

  const q = useQuery({ queryKey: ["site-menus"], queryFn: () => api.get("/admin/site-menus"), enabled: can("settings:read") });

  const create = useMutation({
    mutationFn: () => api.post("/admin/site-menus", { ...f, sort_order: Number(f.sort_order || 0), badge_text: f.badge_text || null }),
    onSuccess: () => { toast.ok("Menu link added"); setOpen(false); setF({ location: "header", label: "", href: "/", sort_order: "10", badge_text: "" }); void qc.invalidateQueries({ queryKey: ["site-menus"] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  const toggle = useMutation({
    mutationFn: (m: Row) => api.patch(`/admin/site-menus/${m.id}`, { is_visible: !m.is_visible }),
    onSuccess: () => { toast.ok("Menu visibility updated"); void qc.invalidateQueries({ queryKey: ["site-menus"] }); },
  });
  const del = useMutation({
    mutationFn: (id: string) => api.del(`/admin/site-menus/${id}`),
    onSuccess: () => { toast.ok("Menu link deleted"); void qc.invalidateQueries({ queryKey: ["site-menus"] }); },
  });

  if (!can("settings:read")) return <Forbidden required="settings:read" />;
  const items = asArr(q.data?.items).filter((m) => locFilter === "all" || m.location === locFilter);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Site & Menu Builder"
        sub="Manage every Header link, More dropdown, Footer column, and jump to Page Sections."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/pages" className="a-btn"><LayoutTemplate size={14} />Edit Page Sections</Link>
            <Link href="/admin/settings" className="a-btn">Header CTA &amp; Branding</Link>
            {can("settings:update") && <Button variant="primary" onClick={() => setOpen(true)}><Plus size={14} />Add Menu Link</Button>}
          </div>
        }
      />

      <Card>
        <div className="a-bb flex items-center justify-between gap-2 p-3">
          <span className="text-sm font-medium">Filter by placement:</span>
          <Select className="!w-auto" value={locFilter} options={["all", ...LOCATIONS]} onChange={(e) => setLocFilter(e.target.value)} />
        </div>
        <div className="a-hscroll"><table className="a-table">
          <thead><tr><th>Placement</th><th>Label</th><th>URL</th><th>Order</th><th>Visible</th><th>Actions</th></tr></thead>
          <tbody>{items.map((m) => (
            <tr key={m.id}>
              <td><Badge tone="info">{m.location}</Badge></td>
              <td className="font-semibold">{m.label}</td>
              <td className="font-mono text-xs">{m.href}</td>
              <td>{m.sort_order}</td>
              <td><Badge tone={m.is_visible ? "ok" : "warn"}>{m.is_visible ? "Visible" : "Hidden"}</Badge></td>
              <td className="flex gap-1.5">
                {can("settings:update") && <Button size="sm" onClick={() => toggle.mutate(m)}>{m.is_visible ? <EyeOff size={13} /> : <Eye size={13} />}</Button>}
                {can("settings:update") && <Button size="sm" onClick={() => del.mutate(m.id)}><Trash2 size={13} /></Button>}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Add Navigation Link" footer={<><Button onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" disabled={!f.label || !f.href} loading={create.isPending} onClick={() => create.mutate()}>Save</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Placement"><Select value={f.location} options={LOCATIONS} onChange={(e) => setF((s) => ({ ...s, location: e.target.value }))} /></Field>
          <Field label="Sort Order"><Input type="number" value={f.sort_order} onChange={(e) => setF((s) => ({ ...s, sort_order: e.target.value }))} /></Field>
          <Field label="Label" required><Input value={f.label} onChange={(e) => setF((s) => ({ ...s, label: e.target.value }))} placeholder="e.g. Transformations" /></Field>
          <Field label="URL / Path" required><Input value={f.href} onChange={(e) => setF((s) => ({ ...s, href: e.target.value }))} placeholder="/gallery" /></Field>
        </div>
      </Modal>
    </div>
  );
}
