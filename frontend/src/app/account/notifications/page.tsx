import type { Metadata } from "next";
import { NotificationsView } from "@/components/account/Misc";

export const metadata: Metadata = { title: "Notifications" };
export default function Page() {
  return <NotificationsView />;
}
