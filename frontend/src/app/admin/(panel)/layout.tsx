"use client";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AdminShell } from "@/components/admin/Shell";
import { Spinner } from "@/components/admin/ui";
import { landingFor, useAuth } from "@/lib/admin/auth";

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, role, permissions } = useAuth();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => { if (!loading && !user) router.replace(`/admin/login?next=${encodeURIComponent(path)}`); }, [loading, user, router, path]);
  // Staff with a role-specific landing page are redirected from the bare dashboard URL.
  useEffect(() => {
    if (!loading && user && path === "/admin") { const l = landingFor(role, permissions); if (l !== "/admin") router.replace(l); }
  }, [loading, user, path, role, permissions, router]);
  if (loading || !user) return <div className="flex min-h-dvh items-center justify-center"><Spinner size={28} /></div>;
  return <AdminShell>{children}</AdminShell>;
}
