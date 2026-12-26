"use client";
import Link from "next/link";
import { CalendarCheck, CreditCard, Dumbbell, HeartHandshake, ScanLine, Target, UserPlus, UsersRound } from "lucide-react";
import { PageHeader } from "@/components/admin/ui";

const TILES = [
  { href: "/admin/checkin", label: "QR Check-in", sub: "Scan or search member", icon: ScanLine },
  { href: "/admin/members", label: "Members & 360", sub: "Add member or collect cash", icon: UsersRound },
  { href: "/admin/leads", label: "Walk-ins & Leads", sub: "Capture & follow up", icon: Target },
  { href: "/admin/crm", label: "Renewals & CRM", sub: "Churn, PT & analytics", icon: HeartHandshake },
  { href: "/admin/operations", label: "Compliance & Ops", sub: "Exercises, lockers, expenses", icon: Dumbbell },
  { href: "/admin/payments", label: "Cash & Payments", sub: "Confirm cash & invoices", icon: CreditCard },
  { href: "/admin/schedule", label: "Class Schedule", sub: "Today's sessions", icon: CalendarCheck },
  { href: "/admin/my-classes", label: "Trainer View", sub: "My clients & classes", icon: UserPlus },
];

export default function EasyModePage() {
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <PageHeader title="Easy Mode" sub="Quick-action mobile workspace for Reception & Trainers." />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {TILES.map((t) => (
          <Link key={t.href} href={t.href} className="a-card flex flex-col items-center justify-center gap-2 p-5 text-center transition hover:border-[var(--accent)]">
            <div className="a-accent-bg flex h-12 w-12 items-center justify-center rounded-2xl"><t.icon size={24} /></div>
            <p className="font-semibold">{t.label}</p>
            <p className="a-muted text-xs">{t.sub}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
