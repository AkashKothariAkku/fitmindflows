import { Logo } from "@/components/site/Logo";
import Link from "next/link";
import type { Metadata } from "next";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="surface-dark relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-12">
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_0%,rgba(249,156,0,0.18),transparent)]" />
      <ThemeToggle className="absolute right-4 top-4" />
      <a href="#main" className="skip-link">Skip to main content</a>
      <Link href="/" className="relative mb-8 flex items-center gap-3" aria-label="FitMindFlows home">
        <Logo className="h-12 w-auto" priority />
        <span className="font-display text-2xl font-bold uppercase text-white">FitMindFlows</span>
      </Link>
      <main id="main" className="glass relative w-full max-w-md rounded-3xl p-6 sm:p-8">{children}</main>
    </div>
  );
}
