import Link from "next/link";
import { Compass } from "lucide-react";

export default function AdminNotFound() {
  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <Compass size={44} className="a-muted mx-auto mb-3" aria-hidden="true" />
      <h1 className="font-display text-2xl font-bold">404 - Screen not found</h1>
      <p className="a-muted mt-2">There is no admin screen at this address. Use the menu or press Ctrl+K to jump to a screen.</p>
      <Link href="/admin" className="a-btn a-btn-primary mt-5 inline-flex">Back to dashboard</Link>
    </div>
  );
}
