import type { Metadata } from "next";
import { ClassesView } from "@/components/account/Activity";

export const metadata: Metadata = { title: "Classes" };
export default function Page() {
  return <ClassesView />;
}
