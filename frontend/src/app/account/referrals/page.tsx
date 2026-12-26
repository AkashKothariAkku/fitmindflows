import type { Metadata } from "next";
import { ReferralsView } from "@/components/account/Referrals";

export const metadata: Metadata = { title: "Referrals" };
export default function Page() {
  return <ReferralsView />;
}
