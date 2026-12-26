import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/site/AuthForms";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };
export default function LoginPage() {
  return (<>
    <h1 className="font-display text-3xl font-bold uppercase text-white">Welcome back</h1>
    <p className="mb-6 mt-1 text-sm text-white/60">Sign in to book classes, renew and track progress.</p>
    <LoginForm />
    <p className="mt-6 text-center text-sm text-white/60">New here? <Link href="/signup" className="font-semibold text-brand hover:underline">Create an account</Link></p>
  </>);
}
