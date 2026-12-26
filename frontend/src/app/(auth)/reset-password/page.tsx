import type { Metadata } from "next";
import { ResetForm } from "@/components/site/AuthForms";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false, follow: false } };
export default function ResetPage() {
  return (<>
    <h1 className="font-display text-3xl font-bold uppercase text-white">New password</h1>
    <p className="mb-6 mt-1 text-sm text-white/60">Choose a strong password you have not used before.</p>
    <ResetForm />
  </>);
}
