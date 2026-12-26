import type { Metadata } from "next";
import { AccountShell } from "@/components/account/Shell";

export const metadata: Metadata = { title: { default: "My account", template: "%s | My account" }, robots: { index: false, follow: false } };

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return <div className="surface-dark"><AccountShell>{children}</AccountShell></div>;
}
