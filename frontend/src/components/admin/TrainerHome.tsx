"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { addDays, format } from "date-fns";
import { CalendarX2, Users } from "lucide-react";
import { api, asPaged, Row } from "@/lib/admin/api";
import { useAuth } from "@/lib/admin/auth";
import { fdate } from "@/lib/admin/util";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Skeleton } from "./ui";
import { Forbidden } from "./Shell";

/** Landing page for the `trainer` role. The backend scopes these endpoints to the trainer's own classes/clients. */
export function TrainerHome() {
  const { can, user } = useAuth();
  const from = format(new Date(), "yyyy-MM-dd"), to = format(addDays(new Date(), 13), "yyyy-MM-dd");
  const sessions = useQuery({
    queryKey: ["class-sessions", "mine", from], enabled: can("classes:read"),
    queryFn: async () => {
      const p = asPaged(await api.get("/admin/class-sessions", { from, to, page_size: 200, sort: "starts_at" }));
      const lo = new Date(from + "T00:00").getTime(), hi = addDays(new Date(from + "T00:00"), 14).getTime();
      return p.items.filter((s) => { const t = new Date(s.starts_at).getTime(); return t >= lo && t < hi; }).sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)));
    },
  });
  const clients = useQuery({ queryKey: ["members", "mine"], enabled: can("members:read"), queryFn: async () => asPaged(await api.get("/admin/members", { page_size: 50 })) });
  if (!can("classes:read") && !can("members:read")) return <Forbidden required="classes:read" />;
  const byDay = new Map<string, Row[]>();
  (sessions.data ?? []).forEach((s) => { const k = format(new Date(s.starts_at), "yyyy-MM-dd"); byDay.set(k, [...(byDay.get(k) ?? []), s]); });
  return (
    <div className="space-y-4">
      <PageHeader title={`My classes${user?.full_name ? ` - ${String(user.full_name).split(" ")[0]}` : ""}`} sub="Your next two weeks of classes and the clients assigned to you."
        actions={<>{can("workout_plans:read") && <Link href="/admin/workout-plans" className="a-btn">Workout plans</Link>}{can("diet_plans:read") && <Link href="/admin/diet-plans" className="a-btn">Diet plans</Link>}</>} />
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <Card>
          <CardHeader title="Upcoming classes" sub={`${from} to ${to}`} />
          {sessions.isLoading ? <div className="space-y-2 p-4"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
            : sessions.error ? <p className="p-6 text-center text-red-500" role="alert">{(sessions.error as Error).message}</p>
            : !byDay.size ? <EmptyState icon={<CalendarX2 size={32} />} title="No classes assigned to you" hint="Classes appear here once an admin links your login to your trainer profile (Trainers > Linked user account) and schedules sessions for you." />
            : <div className="divide-y divide-[var(--line)]">{[...byDay.entries()].map(([day, list]) => (
              <section key={day} className="px-4 py-3" aria-label={fdate(day, "EEEE d MMMM")}>
                <h3 className="mb-1.5 font-semibold">{fdate(day, "EEEE, d MMM")}</h3>
                <ul className="space-y-1.5">{list.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3">
                    <span><span className="a-accent font-semibold">{format(new Date(s.starts_at), "h:mm a")}</span> <span className={s.status === "cancelled" ? "line-through" : ""}>{s.title ?? s.program_title ?? "Class"}</span>{s.branch_name ? <span className="a-muted"> - {s.branch_name}</span> : null}{s.room ? <span className="a-muted"> - {s.room}</span> : null}</span>
                    <span className="flex items-center gap-2"><span className="a-muted text-[12px]">{s.booked_count ?? 0}/{s.capacity ?? "-"} booked</span>{s.status && s.status !== "scheduled" && <Badge>{s.status}</Badge>}</span>
                  </li>))}</ul>
              </section>))}</div>}
        </Card>
        <Card>
          <CardHeader title="My clients" sub={clients.data ? `${clients.data.total} assigned` : undefined} actions={<Users size={16} className="a-muted" aria-hidden="true" />} />
          {clients.isLoading ? <div className="p-4"><Skeleton className="h-10" /></div>
            : !clients.data?.items.length ? <EmptyState title="No clients yet" hint="Members who book your classes are listed here." />
            : <ul className="divide-y divide-[var(--line)]">{clients.data.items.map((m) => (
              <li key={m.id} className="flex items-center justify-between px-4 py-2.5"><span><Link href={`/admin/members/${m.id}`} className="font-semibold hover:underline">{m.full_name}</Link><span className="a-muted block text-[12px]">{m.active_subscription?.plan_name ?? "No active plan"}</span></span>{m.membership_status && <Badge>{m.membership_status}</Badge>}</li>))}</ul>}
        </Card>
      </div>
    </div>
  );
}
