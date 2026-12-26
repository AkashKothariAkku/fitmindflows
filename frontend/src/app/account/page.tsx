import type { Metadata } from "next";
import { DashboardView } from "@/components/account/Dashboard";

export const metadata: Metadata = { title: "Dashboard" };
export default function Page() {
  return <DashboardView />;
}
