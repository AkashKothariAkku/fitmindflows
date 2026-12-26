import type { ReactNode } from "react";
import { Breadcrumbs, type Crumb } from "@/components/seo/Breadcrumbs";
import { cn } from "@/components/ui/cn";
import { Reveal } from "./Reveal";

export function Section({ eyebrow, title, subtitle, children, className, id, align = "left", action, alt, srTitle }: {
  eyebrow?: string; title?: ReactNode; subtitle?: ReactNode; children: ReactNode; className?: string; id?: string; align?: "left" | "center"; action?: ReactNode; alt?: boolean; srTitle?: string
}) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-h` : undefined} className={cn("section", alt && "bg-ink-800/60", className)}>
      <div className="container-site">
        {srTitle && !title && <h2 className="sr-only">{srTitle}</h2>}
        {(title || eyebrow) && (
          <Reveal className={cn("mb-10 flex flex-col gap-4 sm:mb-12 md:flex-row md:items-end md:justify-between", align === "center" && "items-center text-center md:flex-col md:items-center")}>
            <div className={cn("max-w-2xl", align === "center" && "mx-auto")}>
              {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
              {title && <h2 id={id ? `${id}-h` : undefined} className="h-section text-white">{title}</h2>}
              {subtitle && <p className="mt-3 text-base text-white/60">{subtitle}</p>}
            </div>
            {action}
          </Reveal>
        )}
        {children}
      </div>
    </section>
  );
}

/** Inner-page hero: breadcrumbs, single h1, intro. */
export function PageHero({ title, intro, crumbs, eyebrow, children, bare }: { title: ReactNode; intro?: ReactNode; crumbs: Crumb[]; eyebrow?: string; children?: ReactNode; bare?: boolean }) {
  return (
    <div className={bare ? "relative" : "relative isolate overflow-hidden border-b border-white/10 bg-ink-800"}>
      {!bare && <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(60%_80%_at_80%_0%,rgba(249,156,0,0.18),transparent)]" />}
      <div className="container-site py-12 sm:py-16">
        <Breadcrumbs items={crumbs} className="mb-6" />
        {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
        <h1 className="display max-w-4xl break-words text-4xl text-white sm:text-5xl lg:text-6xl">{title}</h1>
        {intro && <p className="mt-4 max-w-2xl text-base text-white/70 sm:text-lg">{intro}</p>}
        {children && <div className="mt-6">{children}</div>}
      </div>
    </div>
  );
}

export function Grid({ children, cols = 3, className }: { children: ReactNode; cols?: 2 | 3 | 4; className?: string }) {
  const c = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-2 lg:grid-cols-3", 4: "grid-cols-2 lg:grid-cols-4" }[cols];
  return <div className={cn("grid gap-5 sm:gap-6", c, className)}>{children}</div>;
}
