import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { breadcrumbLd } from "@/lib/seo";
import { JsonLd } from "./JsonLd";

export interface Crumb { name: string; path: string }
/** Visible breadcrumb trail + BreadcrumbList JSON-LD. `items` excludes Home (added automatically). */
export function Breadcrumbs({ items, className = "" }: { items: Crumb[]; className?: string }) {
  const all = [{ name: "Home", path: "/" }, ...items];
  return (
    <>
      <JsonLd data={breadcrumbLd(all)} />
      <nav aria-label="Breadcrumb" className={`text-xs text-white/60 ${className}`}>
        <ol className="flex flex-wrap items-center gap-1.5">
          {all.map((c, i) => (
            <li key={c.path} className="flex items-center gap-1.5">
              {i > 0 && <ChevronRight className="h-3 w-3 opacity-50" aria-hidden />}
              {i === all.length - 1 ? <span aria-current="page" className="text-white/90">{c.name}</span> : <Link href={c.path} className="-my-1.5 inline-block rounded px-0.5 py-1.5 hover:text-brand">{c.name}</Link>}
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}
