import type { Metadata } from "next";
import Link from "next/link";
import { OtpForm } from "@/components/site/AuthForms";

export const metadata: Metadata = { title: "Sign in with OTP", robots: { index: false, follow: false } };
export default function OtpPage() {
  return (<>
    <h1 className="font-display text-3xl font-bold uppercase text-white">Sign in with OTP</h1>
    <p className="mb-6 mt-1 text-sm text-white/60">We will text a one-time code to your mobile.</p>
    <OtpForm />
    <p className="mt-6 text-center text-sm"><Link href="/login" className="inline-block rounded px-1 py-2 text-brand hover:underline">Use email and password</Link></p>
  </>);
}
