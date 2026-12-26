import Link from "next/link";
import { CalendarCheck, MapPin, MessageCircle, Phone } from "lucide-react";
import { telLink, waLink } from "@/lib/format";

/** Floating WhatsApp (desktop + mobile) and the sticky mobile bottom action bar. Pure server markup, no JS. */
export function FloatingActions({ phone, whatsapp }: { phone: string; whatsapp: string }) {
  const wa = waLink(whatsapp);
  const it = "flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-xs font-semibold text-white/80 active:bg-white/5";
  return (
    <>
      {wa && (
        <a href={wa} target="_blank" rel="noopener noreferrer" aria-label="Chat with us on WhatsApp"
          className="fixed bottom-20 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#25d366] text-white shadow-2xl transition hover:scale-105 lg:bottom-6 lg:right-6">
          <MessageCircle className="h-7 w-7" aria-hidden />
        </a>
      )}
      <nav aria-label="Quick actions" className="pb-safe fixed inset-x-0 bottom-0 z-40 flex border-t border-white/10 bg-ink-900/95 backdrop-blur-xl lg:hidden">
        <a href={telLink(phone)} className={it}><Phone className="h-5 w-5 text-brand" aria-hidden />Call</a>
        <Link href="/locations" className={it}><MapPin className="h-5 w-5 text-brand" aria-hidden />Find gym</Link>
        <Link href="/free-trial" className="m-1.5 flex flex-[1.4] items-center justify-center gap-2 rounded-full bg-brand text-sm font-bold text-ink"><CalendarCheck className="h-5 w-5" aria-hidden />Free trial</Link>
      </nav>
    </>
  );
}
