import type { Metadata } from "next";
import Link from "next/link";
import { ForgotForm } from "@/components/site/AuthForms";

export const metadata: Metadata = { title: "Forgot password", robots: { index: false, follow: false } };
export default function ForgotPage() {
  return (<>
    <h1 className="font-display text-3xl font-bold uppercase text-white">Reset password</h1>
    <p className="mb-6 mt-1 text-sm text-white/60">Enter your email and we will send a reset link.</p>
    <ForgotForm />
    <p className="mt-6 text-center text-sm"><Link href="/login" className="inline-block rounded px-1 py-2 text-brand hover:underline">Back to sign in</Link></p>
  </>);
}
