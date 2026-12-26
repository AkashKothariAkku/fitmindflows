"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { Search, Undo2 } from "lucide-react";
import { api, asPaged, Row } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { fdt, inr } from "@/lib/admin/util";
import { Button, Card, Field, Input, Modal, PageHeader, Select, Textarea, useToast } from "./ui";
import { DataTable, Pagination } from "./DataTable";
import { Forbidden } from "./Shell";
import { MediaLibrary } from "./Media";

/* ---------------- Media page ---------------- */
export function MediaPage() {
  const { can } = useAuth();
  if (!can("media:read")) return <Forbidden required="media:read" />;
  return <div><PageHeader title="Media library" sub="Upload images, set alt text (required for SEO), copy URLs." /><MediaLibrary canManage={can("media:create")} /></div>;
}

/* ---------------- Bookings ---------------- */
export function BookingsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const params = { page, page_size: 20, status, q, sort: "-booked_at" };
  const list = useQuery({ queryKey: ["bookings", params], queryFn: async () => asPaged(await api.get("/admin/bookings", params)), placeholderData: keepPreviousData, enabled: can("bookings:read") });
  const set = useMutation({ mutationFn: ({ id, status }: { id: string; status: string }) => api.patch(`/admin/bookings/${id}`, { status }), onSuccess: () => { toast.ok("Booking updated"); void qc.invalidateQueries({ queryKey: ["bookings"] }); }, onError: (e: Error) => toast.err(e.message) });
  if (!can("bookings:read")) return <Forbidden required="bookings:read" />;
  return (
    <div>
      <PageHeader title="Bookings" sub={list.data ? `${list.data.total} bookings` : undefined} />
      <Card>
        <div className="a-bb flex flex-wrap gap-2 p-3">
          <div className="relative min-w-[220px] flex-1"><Search size={14} className="a-muted absolute left-2.5 top-2.5" /><Input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search member..." className="!pl-8" aria-label="Search bookings" /></div>
          <Select className="!w-auto" aria-label="Status" value={status} placeholder="All statuses" options={["booked", "waitlist", "cancelled", "attended", "no_show"]} onChange={(e) => { setStatus(e.target.value); setPage(1); }} />
        </div>
        <DataTable id="bookings" rows={list.data?.items ?? []} loading={list.isLoading}
          columns={[{ key: "member_name", label: "Member" }, { key: "session.title", label: "Class" }, { key: "session.starts_at", label: "Starts", kind: "datetime" }, { key: "status", label: "Status", kind: "badge" }, { key: "booked_at", label: "Booked", kind: "datetime", hidden: true }]}
          rowActions={(r) => can("bookings:update") && ["booked", "waitlist"].includes(r.status) ? <span className="inline-flex gap-1"><Button size="sm" onClick={() => set.mutate({ id: r.id, status: "attended" })}>Attended</Button><Button size="sm" onClick={() => set.mutate({ id: r.id, status: "no_show" })}>No-show</Button><Button size="sm" variant="ghost" onClick={() => set.mutate({ id: r.id, status: "cancelled" })}>Cancel</Button></span> : null} />
        {list.data && <Pagination page={page} pageSize={20} total={list.data.total} onPage={setPage} />}
      </Card>
    </div>
  );
}

/* ---------------- Payments ---------------- */
export function PaymentsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [gateway, setGateway] = useState("");
  const [q, setQ] = useState("");
  const [refund, setRefund] = useState<Row | null>(null);
  const [reason, setReason] = useState("");
  const [amount, setAmount] = useState("");
  const params = { page, page_size: 20, status, gateway, q, sort: "-created_at" };
  const list = useQuery({ queryKey: ["payments", params], queryFn: async () => asPaged(await api.get("/admin/payments", params)), placeholderData: keepPreviousData, enabled: can("payments:read") });
  const doRefund = useMutation({
    mutationFn: () => api.post(`/admin/payments/${refund!.id}/refund`, { reason }),
    onSuccess: () => { toast.ok("Payment refunded"); setRefund(null); setReason(""); setAmount(""); void qc.invalidateQueries({ queryKey: ["payments"] }); },
    onError: (e: Error) => toast.err(e.message),
  });
  if (!can("payments:read")) return <Forbidden required="payments:read" />;
  const paidSum = (list.data?.items ?? []).filter((p) => p.status === "paid").reduce((a, p) => a + Number(p.amount ?? 0), 0);
  return (
    <div>
      <PageHeader title="Payments" sub={list.data ? `${list.data.total} payments - ${inr(paidSum)} paid on this page` : undefined} />
      <Card>
        <div className="a-bb flex flex-wrap gap-2 p-3">
          <div className="relative min-w-[220px] flex-1"><Search size={14} className="a-muted absolute left-2.5 top-2.5" /><Input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Invoice no, member, gateway id..." className="!pl-8" aria-label="Search payments" /></div>
          <Select className="!w-auto" aria-label="Status" value={status} placeholder="All statuses" options={["created", "paid", "failed", "refunded"]} onChange={(e) => { setStatus(e.target.value); setPage(1); }} />
          <Select className="!w-auto" aria-label="Gateway" value={gateway} placeholder="All methods" options={["razorpay", "cash", "upi", "card", "pos"]} onChange={(e) => { setGateway(e.target.value); setPage(1); }} />
        </div>
        <DataTable id="payments" rows={list.data?.items ?? []} loading={list.isLoading}
          columns={[{ key: "invoice_no", label: "Invoice" }, { key: "member_name", label: "Member" }, { key: "plan_name", label: "Plan" }, { key: "amount", label: "Amount", kind: "money" }, { key: "gateway", label: "Method", kind: "badge" }, { key: "status", label: "Status", kind: "badge" }, { key: "created_at", label: "Date", kind: "datetime" }, { key: "gateway_payment_id", label: "Gateway ID", hidden: true }]}
          rowActions={(r) => can("payments:update") && r.status === "paid" ? <Button size="sm" onClick={() => { setRefund(r); setAmount(String(r.amount ?? "")); }}><Undo2 size={13} />Refund</Button> : null} />
        {list.data && <Pagination page={page} pageSize={20} total={list.data.total} onPage={setPage} />}
      </Card>
      <Modal open={!!refund} onClose={() => setRefund(null)} title={`Refund ${refund?.invoice_no ?? ""}`} footer={<><Button onClick={() => setRefund(null)}>Cancel</Button><Button variant="danger" loading={doRefund.isPending} onClick={() => doRefund.mutate()}>Refund {amount ? inr(amount) : ""}</Button></>}>
        <div className="space-y-3"><p className="a-muted">Refunds via Razorpay are sent to the original payment method. Offline payments are only marked refunded.</p>
          <p className="font-semibold">Full refund of {inr(amount)}</p>
          <Field label="Reason"><Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></Field></div>
      </Modal>
    </div>
  );
}

/* ---------------- Audit log ---------------- */
export function AuditPage() {
  const { can } = useAuth();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [resource, setResource] = useState("");
  const [action, setAction] = useState("");
  const [open, setOpen] = useState<Row | null>(null);
  const params = { page, page_size: 25, q, resource, action, sort: "-created_at" };
  const list = useQuery({ queryKey: ["audit", params], queryFn: async () => asPaged(await api.get("/admin/audit-logs", params)), placeholderData: keepPreviousData, enabled: can("audit:read") });
  if (!can("audit:read")) return <Forbidden required="audit:read" />;
  return (
    <div>
      <PageHeader title="Audit log" sub="Every change made in the admin, who did it and from where." />
      <Card>
        <div className="a-bb flex flex-wrap gap-2 p-3">
          <div className="relative min-w-[220px] flex-1"><Search size={14} className="a-muted absolute left-2.5 top-2.5" /><Input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search user, resource id..." className="!pl-8" aria-label="Search audit log" /></div>
          <Input className="!w-40" value={resource} onChange={(e) => { setResource(e.target.value); setPage(1); }} placeholder="Resource" aria-label="Resource" />
          <Select className="!w-auto" aria-label="Action" value={action} placeholder="All actions" options={["create", "update", "delete", "offline_sale", "refund", "check_in", "note", "assign", "generate"]} onChange={(e) => { setAction(e.target.value); setPage(1); }} />
        </div>
        <DataTable id="audit" rows={list.data?.items ?? []} loading={list.isLoading} onRowClick={setOpen}
          columns={[{ key: "created_at", label: "When", kind: "datetime" }, { key: "user_name|user_email", label: "Who" }, { key: "action", label: "Action", kind: "badge" }, { key: "resource", label: "Resource" }, { key: "resource_id", label: "ID", hidden: true }, { key: "ip", label: "IP", hidden: true }]} />
        {list.data && <Pagination page={page} pageSize={25} total={list.data.total} onPage={setPage} />}
      </Card>
      <Modal open={!!open} onClose={() => setOpen(null)} title={`${open?.action} ${open?.resource}`} wide>
        {open && <div className="space-y-3"><p className="a-muted">{fdt(open.created_at)} - IP {open.ip ?? "-"} - {open.resource_id}</p><pre tabIndex={0} role="region" aria-label="Change diff (JSON)" className="a-panel2 a-line max-h-96 overflow-auto rounded-lg p-3 text-[12px]">{JSON.stringify(open.diff ?? {}, null, 2)}</pre><p className="a-muted break-all text-[11px]">{open.ua}</p></div>}
      </Modal>
    </div>
  );
}
