import type { Metadata } from "next";
import Link from "next/link";
import { SignupForm } from "@/components/site/AuthForms";

export const metadata: Metadata = { title: "Create account", robots: { index: false, follow: false } };
export default async function SignupPage({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const { ref } = await searchParams;
  return (<>
    <h1 className="font-display text-3xl font-bold uppercase text-white">Join FitMindFlows</h1>
    <p className="mb-6 mt-1 text-sm text-white/60">Create your member account in under a minute.</p>
    <SignupForm refCode={ref} />
    <p className="mt-6 text-center text-sm text-white/60">Already a member? <Link href="/login" className="font-semibold text-brand hover:underline">Sign in</Link></p>
  </>);
}
