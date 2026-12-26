import Link from "next/link";
import { ArrowRight, Clock, MapPin, Quote, Star } from "lucide-react";
import { Badge, Stars } from "@/components/ui/Card";
import { Media } from "@/components/ui/Media";
import { durationLabel, fmtDate, inr, pct, stripHtml, truncate } from "@/lib/format";
import { amenityName, authorName } from "@/lib/site";
import type { BlogPost, Branch, Plan, Program, Testimonial, Trainer } from "@/lib/types";
import { OpenNow } from "./OpenNow";

export function ProgramCard({ p, priority }: { p: Program; priority?: boolean }) {
  return (
    <Link href={`/programs/${p.slug}`} className="card-dark group block overflow-hidden">
      <Media src={p.image} alt={`${p.title} training at FitMindFlows`} ratio="aspect-[4/3]" rounded="rounded-none" priority={priority}
        sizes="(max-width:640px) 100vw,(max-width:1024px) 50vw,33vw" imgClassName="transition duration-700 group-hover:scale-105" />
      <div className="p-5">
        <div className="mb-2 flex flex-wrap gap-2">{p.category && <Badge tone="brand" className="capitalize">{p.category}</Badge>}{p.level && <Badge>{p.level}</Badge>}</div>
        <h3 className="font-display text-xl font-bold text-white">{p.title}</h3>
        {p.tagline && <p className="mt-1 line-clamp-2 text-sm text-white/60">{p.tagline}</p>}
        <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand">Explore <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" aria-hidden /></span>
      </div>
    </Link>
  );
}

export function BranchCard({ b, priority }: { b: Branch; priority?: boolean }) {
  return (
    <Link href={`/locations/${b.slug}`} className="card-dark group block overflow-hidden">
      <Media src={b.hero_image} alt={`${b.name} gym`} ratio="aspect-[16/10]" rounded="rounded-none" priority={priority} sizes="(max-width:640px) 100vw,(max-width:1024px) 50vw,33vw" imgClassName="transition duration-700 group-hover:scale-105" />
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-display text-xl font-bold text-white">{b.name}</h3>
          {b.rating ? <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-brand"><Star className="h-4 w-4 fill-current" aria-hidden />{b.rating.toFixed(1)}</span> : null}
        </div>
        <p className="mt-2 flex gap-2 text-sm text-white/60"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />{b.address}</p>
        <div className="mt-3 flex items-center justify-between"><OpenNow timings={b.timings} /><span className="inline-flex items-center gap-1 text-sm font-semibold text-brand">View <ArrowRight className="h-4 w-4" aria-hidden /></span></div>
        {b.amenities && b.amenities.length > 0 && <p className="mt-3 line-clamp-1 text-xs text-white/60">{b.amenities.slice(0, 4).map(amenityName).join(" · ")}</p>}
      </div>
    </Link>
  );
}

export function PlanCard({ p, cta = "Choose plan" }: { p: Plan; cta?: string }) {
  const off = pct(p.mrp, p.price);
  return (
    <div className={`relative flex flex-col rounded-2xl border p-6 ${p.is_popular ? "border-brand bg-brand/[0.07]" : "border-white/10 bg-white/[0.04]"}`}>
      {p.is_popular && <Badge tone="solid" className="absolute -top-3 left-6">Most popular</Badge>}
      <h3 className="font-display text-xl font-bold text-white">{p.name}</h3>
      <p className="mt-1 text-sm text-white/60">{durationLabel(p.duration_days)}</p>
      <p className="mt-5 flex flex-wrap items-end gap-x-2 gap-y-1"><span className="font-display text-4xl font-bold text-white">{inr(p.price)}</span>{p.mrp && p.mrp > p.price ? <span className="pb-1 text-sm text-white/60 line-through">{inr(p.mrp)}</span> : null}{off ? <Badge tone="success" className="mb-1">{off}% off</Badge> : null}</p>
      {p.description && <p className="mt-3 text-sm text-white/60">{p.description}</p>}
      <ul className="mt-5 flex-1 space-y-2 text-sm text-white/80">{(p.features ?? []).slice(0, 6).map((f) => <li key={f} className="flex gap-2"><span className="text-brand" aria-hidden>✓</span>{f}</li>)}</ul>
      <Link href={`/account/checkout?plan=${p.slug}`} className="mt-6 inline-flex h-11 items-center justify-center rounded-full bg-brand px-6 text-sm font-semibold text-ink hover:bg-brand-400">{cta}</Link>
    </div>
  );
}

export function TrainerCard({ t }: { t: Trainer }) {
  return (
    <Link href={`/trainers/${t.slug}`} className="card-dark group block overflow-hidden">
      <Media src={t.photo} alt={`${t.name}, fitness trainer`} ratio="aspect-[4/5]" rounded="rounded-none" sizes="(max-width:640px) 50vw,(max-width:1024px) 33vw,25vw" imgClassName="object-top transition duration-700 group-hover:scale-105" />
      <div className="p-4">
        <h3 className="font-display text-lg font-bold text-white">{t.name}</h3>
        <p className="line-clamp-1 text-sm text-white/60">{(t.specialties ?? []).slice(0, 3).join(" · ")}</p>
        {t.experience_years ? <p className="mt-1 text-xs text-brand">{t.experience_years}+ years experience</p> : null}
      </div>
    </Link>
  );
}

export function TestimonialCard({ t }: { t: Testimonial }) {
  return (
    <figure className="flex h-full flex-col rounded-2xl border border-white/10 bg-white/[0.04] p-6">
      <Quote className="h-6 w-6 text-brand" aria-hidden />
      <blockquote className="mt-3 flex-1 text-sm leading-relaxed text-white/80">{t.body}</blockquote>
      <figcaption className="mt-5 flex items-center gap-3">
        <Media src={t.photo} alt={t.name} ratio="aspect-square" className="h-11 w-11 shrink-0" rounded="rounded-full" sizes="44px" />
        <span><span className="block text-sm font-semibold text-white">{t.name}</span><span className="block text-xs text-white/60">{t.role}</span></span>
        {t.rating ? <Stars value={t.rating} className="ml-auto" /> : null}
      </figcaption>
    </figure>
  );
}

export function PostCard({ p, priority }: { p: BlogPost; priority?: boolean }) {
  return (
    <article className="card-dark group overflow-hidden">
      <Link href={`/blog/${p.slug}`} className="block">
        <Media src={p.cover_image} alt={p.cover_alt || p.title} ratio="aspect-[16/9]" rounded="rounded-none" priority={priority} sizes="(max-width:640px) 100vw,(max-width:1024px) 50vw,33vw" imgClassName="transition duration-700 group-hover:scale-105" />
        <div className="p-5">
          <div className="mb-2 flex items-center gap-2 text-xs text-white/60">{p.category && <Badge tone="brand">{p.category.name}</Badge>}<time dateTime={p.published_at}>{fmtDate(p.published_at)}</time>{p.reading_minutes ? <span className="flex items-center gap-1"><Clock className="h-3 w-3" aria-hidden />{p.reading_minutes} min</span> : null}</div>
          <h3 className="font-display text-lg font-bold leading-snug text-white">{p.title}</h3>
          <p className="mt-2 line-clamp-2 text-sm text-white/60">{truncate(stripHtml(p.excerpt || p.content_html || ""), 140)}</p>
          {authorName(p.author) && <p className="mt-3 text-xs text-white/60">By {authorName(p.author)}</p>}
        </div>
      </Link>
    </article>
  );
}
