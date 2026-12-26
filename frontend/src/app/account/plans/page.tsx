import type { Metadata } from "next";
import { PlansView } from "@/components/account/Misc";

export const metadata: Metadata = { title: "Workout & diet" };
export default function Page() {
  return <PlansView />;
}
