import type { Metadata, Viewport } from "next";
import "./admin.css";
import { AdminProviders } from "@/components/admin/Providers";

export const metadata: Metadata = {
  title: { default: "Admin | FitMindFlows", template: "%s | FitMindFlows Admin" },
  robots: { index: false, follow: false, nocache: true },
};

/** viewport-fit=cover activates the safe-area insets used by the sticky header, sheets and toasts; resizes-content lets Android shrink the layout for the on-screen keyboard. */
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content" };

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return <AdminProviders>{children}</AdminProviders>;
}
