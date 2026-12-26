import type { Metadata } from "next";
import { CheckoutView } from "@/components/account/Membership";

export const metadata: Metadata = { title: "Checkout" };
export default function Page() {
  return <CheckoutView />;
}
