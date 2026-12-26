import type { Metadata } from "next";
import { ProgressView } from "@/components/account/Activity";

export const metadata: Metadata = { title: "Progress" };
export default function Page() {
  return <ProgressView />;
}
