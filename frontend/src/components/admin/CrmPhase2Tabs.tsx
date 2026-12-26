"use client";
import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, BarChart3, MessageSquare, Package, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { api, Row } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { asArr, fdt, inr } from "@/lib/admin/util";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Select, Skeleton, Textarea, useToast } from "./ui";
import { RelationSelect } from "./fields";

const POS_CATS = ["supplement", "merch", "locker", "day_pass", "other"];
const POS_METHODS = ["cash", "upi", "card", "pos"];
const TPL_CATS = ["renewal", "winback", "missed_workout", "welcome", "pt", "general"];

export function PosTab() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [prodOpen, setProdOpen] = useState(false);
  const [saleOpen, setSaleOpen] = useState(false);
  const [pf, setPf] = useState<Row>({ name: "", sku: "", category: "supplement", price: "", stock_qty: "10" });
  const [sf, setSf] = useState<Row>({ user_id: "", product_id: "", qty: "1", payment_method: "upi", reference: "" });

  const prods = useQuery({ queryKey: ["pos-products"], queryFn: () => api.get("/admin/pos/products"), enabled: can("payments:read") });
  const orders = useQuery({ queryKey: ["pos-orders"], queryFn: () => api.get("/admin/pos/orders"), enabled: can("payments:read") });

  const addProd = useMutation({
    mutationFn: () => api.post("/admin/pos/products", { name: pf.name, sku: pf.sku || undefined, category: pf.category, price: Number(pf.price || 0), stock_qty: Number(pf.stock_qty || 0) }),
    onSuccess: () => { toast.ok("Product added"); setProdOpen(false); setPf({ name: "", sku: "", category: "supplement", price: "", stock_qty: "10" }); void qc.invalidateQueries({ queryKey: ["pos-products"] }); },
    onError: (e: Error) => toast.err(e.message),
  });

  const addSale = useMutation({
    mutationFn: () => api.post("/admin/pos/orders", { user_id: sf.user_id || null, items: [{ product_id: sf.product_id, qty: Number(sf.qty || 1) }], payment_method: sf.payment_method, reference: sf.reference || undefined }),
    onSuccess: (r) => { toast.ok(`Order ${r.invoice_no} recorded`); setSaleOpen(false); setSf({ user_id: "", product_id: "", qty: "1", payment_method: "upi", reference: "" }); void qc.invalidateQueries({ queryKey: ["pos-products"] }); void qc.invalidateQueries({ queryKey: ["pos-orders"] }); },
    onError: (e: Error) => toast.err(e.message),
  });

  const pItems = asArr(prods.data?.items);
  const oItems = asArr(orders.data?.items);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-end gap-2">
        {can("payments:create") && <Button onClick={() => setProdOpen(true)}><Package size={14} />Add Product</Button>}
        {can("payments:create") && <Button variant="primary" disabled={!pItems.length} onClick={() => setSaleOpen(true)}><ShoppingBag size={14} />New POS Sale</Button>}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="a-bb p-3"><h3 className="font-semibold">Retail & Supplement Catalog ({pItems.length})</h3></div>
          <div className="a-hscroll"><table className="a-table">
            <thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th></tr></thead>
            <tbody>{pItems.map((p) => (
              <tr key={p.id}>
                <td><p className="font-semibold">{p.name}</p>{p.sku && <p className="a-muted text-[11px]">{p.sku}</p>}</td>
                <td><Badge>{p.category}</Badge></td>
                <td>{inr(p.price)}</td>
                <td><Badge tone={p.stock_qty <= 3 ? "warn" : "ok"}>{p.stock_qty}</Badge></td>
              </tr>
            ))}</tbody>
          </table></div>
          {!pItems.length && <EmptyState title="No POS products yet" />}
        </Card>

        <Card>
          <div className="a-bb p-3"><h3 className="font-semibold">Recent POS Orders ({oItems.length})</h3></div>
          <div className="a-hscroll"><table className="a-table">
            <thead><tr><th>Invoice</th><th>Customer</th><th>Total</th><th>Method</th><th>Date</th></tr></thead>
            <tbody>{oItems.map((o) => (
              <tr key={o.id}>
                <td className="font-mono text-xs">{o.invoice_no}</td>
                <td>{o.user_id ? <Link href={`/admin/members/${o.user_id}`} className="hover:underline">{o.member_name}</Link> : "Walk-in"}</td>
                <td className="font-semibold">{inr(o.total)}</td>
                <td><Badge>{o.payment_method}</Badge></td>
                <td className="text-xs">{fdt(o.created_at)}</td>
              </tr>
            ))}</tbody>
          </table></div>
          {!oItems.length && <EmptyState title="No POS sales yet" />}
        </Card>
      </div>

      <Modal open={prodOpen} onClose={() => setProdOpen(false)} title="Add POS Product" footer={<><Button onClick={() => setProdOpen(false)}>Cancel</Button><Button variant="primary" disabled={!pf.name || !pf.price} loading={addProd.isPending} onClick={() => addProd.mutate()}>Save</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Product Name" required className="sm:col-span-2"><Input value={pf.name} onChange={(e) => setPf((s) => ({ ...s, name: e.target.value }))} placeholder="Whey Isolate 2kg" /></Field>
          <Field label="SKU"><Input value={pf.sku} onChange={(e) => setPf((s) => ({ ...s, sku: e.target.value }))} /></Field>
          <Field label="Category"><Select value={pf.category} options={POS_CATS} onChange={(e) => setPf((s) => ({ ...s, category: e.target.value }))} /></Field>
          <Field label="Price (₹)" required><Input type="number" value={pf.price} onChange={(e) => setPf((s) => ({ ...s, price: e.target.value }))} /></Field>
          <Field label="Stock Qty"><Input type="number" value={pf.stock_qty} onChange={(e) => setPf((s) => ({ ...s, stock_qty: e.target.value }))} /></Field>
        </div>
      </Modal>

      <Modal open={saleOpen} onClose={() => setSaleOpen(false)} title="Record POS Sale" footer={<><Button onClick={() => setSaleOpen(false)}>Cancel</Button><Button variant="primary" disabled={!sf.product_id} loading={addSale.isPending} onClick={() => addSale.mutate()}>Complete Sale</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Member (optional for Walk-in)" className="sm:col-span-2"><RelationSelect resource="members" labelKey="full_name" value={sf.user_id} onChange={(v) => setSf((s) => ({ ...s, user_id: v }))} /></Field>
          <Field label="Product" required className="sm:col-span-2"><Select value={sf.product_id} placeholder="Select product..." options={pItems.filter((p) => p.is_active && p.stock_qty > 0).map((p) => ({ value: p.id, label: `${p.name} - ${inr(p.price)} (${p.stock_qty} in stock)` }))} onChange={(e) => setSf((s) => ({ ...s, product_id: e.target.value }))} /></Field>
          <Field label="Quantity"><Input type="number" value={sf.qty} onChange={(e) => setSf((s) => ({ ...s, qty: e.target.value }))} /></Field>
          <Field label="Method"><Select value={sf.payment_method} options={POS_METHODS} onChange={(e) => setSf((s) => ({ ...s, payment_method: e.target.value }))} /></Field>
          <Field label="Reference / UPI ID" className="sm:col-span-2"><Input value={sf.reference} onChange={(e) => setSf((s) => ({ ...s, reference: e.target.value }))} /></Field>
        </div>
      </Modal>
    </div>
  );
}

export function TemplatesTab() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<Row>({ name: "", channel: "whatsapp", category: "renewal", body: "" });
  const q = useQuery({ queryKey: ["crm-templates"], queryFn: () => api.get("/admin/crm/templates"), enabled: can("crm:read") });

  const create = useMutation({
    mutationFn: () => api.post("/admin/crm/templates", f),
    onSuccess: () => { toast.ok("Template created"); setOpen(false); setF({ name: "", channel: "whatsapp", category: "renewal", body: "" }); void qc.invalidateQueries({ queryKey: ["crm-templates"] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  const del = useMutation({
    mutationFn: (id: string) => api.del(`/admin/crm/templates/${id}`),
    onSuccess: () => { toast.ok("Template deleted"); void qc.invalidateQueries({ queryKey: ["crm-templates"] }); },
    onError: (e: Error) => toast.err(e.message),
  });

  const items = asArr(q.data?.items);
  return (
    <div className="space-y-3">
      {can("crm:create") && <div className="flex justify-end"><Button variant="primary" onClick={() => setOpen(true)}><Plus size={14} />New Template</Button></div>}
      <div className="grid gap-3 md:grid-cols-2">
        {items.map((t) => (
          <Card key={t.id} className="space-y-2 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2"><MessageSquare size={15} /><span className="font-semibold">{t.name}</span></div>
              <div className="flex items-center gap-1.5">
                <Badge tone="info">{t.channel}</Badge>
                <Badge>{t.category}</Badge>
                {can("crm:delete") && <Button size="sm" onClick={() => del.mutate(t.id)} aria-label="Delete template"><Trash2 size={13} /></Button>}
              </div>
            </div>
            <p className="a-panel2 rounded-lg p-2.5 text-sm">{t.body}</p>
          </Card>
        ))}
      </div>
      {!items.length && <Card><EmptyState title="No message templates" /></Card>}
      <Modal open={open} onClose={() => setOpen(false)} title="New Outreach Template" footer={<><Button onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" disabled={!f.name || !f.body} loading={create.isPending} onClick={() => create.mutate()}>Save</Button></>}>
        <div className="space-y-3">
          <Field label="Name" required><Input value={f.name} onChange={(e) => setF((s) => ({ ...s, name: e.target.value }))} placeholder="e.g. 7-Day Renewal Alert" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Channel"><Select value={f.channel} options={["whatsapp", "email", "sms"]} onChange={(e) => setF((s) => ({ ...s, channel: e.target.value }))} /></Field>
            <Field label="Category"><Select value={f.category} options={TPL_CATS} onChange={(e) => setF((s) => ({ ...s, category: e.target.value }))} /></Field>
          </div>
          <Field label="Message Body" help="Placeholders: {name}, {plan}, {expiry_date}"><Textarea rows={3} value={f.body} onChange={(e) => setF((s) => ({ ...s, body: e.target.value }))} /></Field>
        </div>
      </Modal>
    </div>
  );
}

export function OwnerAnalyticsTab() {
  const { can } = useAuth();
  const q = useQuery({ queryKey: ["crm-analytics"], queryFn: () => api.get("/admin/crm/analytics"), enabled: can("reports:read") });
  if (!can("reports:read")) return <Card className="p-6">Requires reports:read permission.</Card>;
  if (q.isLoading) return <Skeleton className="h-48" />;
  const d = q.data ?? {};
  const rev = (d.revenue ?? {}) as Row;
  const mh = (d.membership_health ?? {}) as Row;
  const funnel = (d.lead_funnel ?? {}) as Row;
  const goals = (d.goal_distribution ?? {}) as Row;
  const sales = asArr(d.sales_leaderboard);
  const trainers = asArr(d.trainer_scorecard);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[["Est. MRR", inr(rev.mrr_estimate ?? 0)], ["Membership (30d)", inr(rev.membership_30d ?? 0)], ["PT Revenue", inr(rev.pt_total ?? 0)], ["POS Revenue", inr(rev.pos_total ?? 0)], ["Avg Member LTV", inr(rev.avg_ltv ?? 0)]].map(([lbl, val]) => (
          <Card key={lbl} className="p-3"><p className="a-muted text-[11px] font-semibold uppercase">{lbl}</p><p className="mt-1 font-display text-2xl font-bold">{val}</p></Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="space-y-2 p-4">
          <h3 className="flex items-center gap-1.5 font-semibold"><BarChart3 size={15} />Membership Health</h3>
          <div className="flex flex-wrap gap-2"><Badge tone="ok">Active: {mh.active ?? 0}</Badge><Badge tone="warn">Frozen: {mh.frozen ?? 0}</Badge><Badge tone="bad">Expired: {mh.expired ?? 0}</Badge></div>
          <p className="text-sm">Retention Rate: <strong>{mh.retention_rate_pct ?? 0}%</strong> · Churn: <strong>{mh.churn_rate_pct ?? 0}%</strong></p>
        </Card>
        <Card className="space-y-2 p-4">
          <h3 className="font-semibold">Lead Funnel ({funnel.total ?? 0} total)</h3>
          <div className="flex flex-wrap gap-1.5">{["new", "contacted", "trial_booked", "converted", "lost"].map((st) => <Badge key={st}>{st}: {String(funnel[st] ?? 0)}</Badge>)}</div>
          <p className="text-sm">Conversion Rate: <strong>{funnel.conversion_rate_pct ?? 0}%</strong></p>
        </Card>
        <Card className="space-y-2 p-4">
          <h3 className="font-semibold">Bodybuilding Goals</h3>
          <div className="flex flex-wrap gap-1.5">{Object.entries(goals).map(([g, c]) => <Badge key={g} tone="info">{g}: {String(c)}</Badge>)}</div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="a-bb p-3"><h3 className="flex items-center gap-1.5 font-semibold"><Award size={15} />Sales Rep Leaderboard</h3></div>
          <div className="a-hscroll"><table className="a-table"><thead><tr><th>Rep</th><th>Assigned</th><th>Converted</th><th>Rate</th></tr></thead><tbody>
            {sales.map((s) => <tr key={s.user_id}><td>{s.name}</td><td>{s.assigned}</td><td>{s.converted}</td><td><Badge tone="ok">{s.conversion_pct}%</Badge></td></tr>)}
          </tbody></table></div>
          {!sales.length && <EmptyState title="No assigned leads yet" />}
        </Card>
        <Card>
          <div className="a-bb p-3"><h3 className="font-semibold">Trainer Scorecard</h3></div>
          <div className="a-hscroll"><table className="a-table"><thead><tr><th>Trainer</th><th>Members</th><th>PT Pkgs</th><th>Sessions</th><th>Check-ins</th></tr></thead><tbody>
            {trainers.map((t) => <tr key={t.trainer_id}><td>{t.name}</td><td>{t.assigned_members}</td><td>{t.pt_packages}</td><td>{t.sessions_delivered}</td><td>{t.checkins_reviewed}</td></tr>)}
          </tbody></table></div>
          {!trainers.length && <EmptyState title="No active trainers" />}
        </Card>
      </div>
    </div>
  );
}
