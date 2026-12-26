import Link from "next/link";
import { ArrowRight, Download, Star } from "lucide-react";
import { JsonLd } from "@/components/seo/JsonLd";
import { Accordion } from "@/components/ui/Accordion";
import { buttonClass } from "@/components/ui/Button";
import { Stars } from "@/components/ui/Card";
import { faqLd } from "@/lib/seo";
import { blockData, getBranches, getFaqs, getGallery, getPlans, getPosts, getPrograms, getSchedule, getTestimonials, getTrainers, type SiteSettings } from "@/lib/site";
import type { Block, BlogPost, Branch, Faq, GalleryItem, Plan, Program, Testimonial, Trainer, ClassSession } from "@/lib/types";
import { BranchFinder } from "./BranchFinder";
import { BranchCard, PlanCard, PostCard, ProgramCard, TestimonialCard, TrainerCard } from "./Cards";
import { DynIcon } from "./DynIcon";
import { GalleryGrid } from "./GalleryGrid";
import { GymPillarsGrid, HeroGymSwitcher, NutritionShowcase, TrainingSplitShowcase, TransformationJourney } from "./GymGraphics";
import { LeadForm } from "./LeadForm";
import { Counter } from "./Motion";
import { Reveal } from "./Reveal";
import { Grid, Section } from "./Section";
import { fmtTime } from "@/lib/format";
import { Media, imageUrl } from "@/components/ui/Media";

export interface BlockCtx {
  settings: SiteSettings; programs: Program[]; branches: Branch[]; plans: Plan[]; trainers: Trainer[]
  testimonials: Testimonial[]; faqs: Faq[]; faqsByPage: Record<string, Faq[]>; gallery: GalleryItem[]; posts: BlogPost[]; sessions: ClassSession[]
}
const NEEDS: Record<string, (keyof BlockCtx)[]> = {
  hero: ["branches", "programs"], programs: ["programs"], plans: ["plans"], trainers: ["trainers"], testimonials: ["testimonials"], faq: ["faqs"],
  gallery: ["gallery"], branches: ["branches"], blog: ["posts"], classes: ["sessions", "branches"], stats: ["branches", "programs", "trainers", "testimonials"], marquee: ["programs"], transformations: ["gallery"],
};
/** Loads only the collections the given blocks need (fetches are cached & de-duplicated by Next). */
export async function loadBlockContext(blocks: Block[], settings: SiteSettings): Promise<BlockCtx> {
  const need = new Set(blocks.flatMap((b) => NEEDS[b.type] ?? []));
  const faqPages = [...new Set(blocks.filter((b) => b.type === "faq").map((b) => String(blockData(b).page || "home")))];
  const now = new Date(), to = new Date(now.getTime() + 7 * 864e5);
  const [programs, branches, plans, trainers, testimonials, faqs, gallery, posts, sessions] = await Promise.all([
    need.has("programs") ? getPrograms() : [], need.has("branches") ? getBranches() : [], need.has("plans") ? getPlans() : [],
    need.has("trainers") ? getTrainers() : [], need.has("testimonials") ? getTestimonials() : [], Promise.all(faqPages.map((pg) => getFaqs(pg))),
    need.has("gallery") ? getGallery() : [], need.has("posts") ? getPosts({ page_size: 3 }).then((r) => r.items) : [],
    need.has("sessions") ? getSchedule({ from: now.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) }) : [],
  ]);
  const faqsByPage: Record<string, Faq[]> = {};
  faqPages.forEach((pg, i) => { faqsByPage[pg] = (faqs as Faq[][])[i] ?? []; });
  return { settings, programs, branches, plans, trainers, testimonials, faqs: faqsByPage[faqPages[0]] ?? [], faqsByPage, gallery, posts, sessions };
}

export const DEFAULT_HOME_BLOCKS: Block[] = [
  { type: "hero" }, { type: "marquee" }, { type: "stats" }, { type: "pillars" }, { type: "training_splits" }, { type: "journey" }, { type: "nutrition" }, { type: "programs" }, { type: "branches" }, { type: "plans" }, { type: "trainers" }, { type: "classes" },
  { type: "transformations" }, { type: "testimonials" }, { type: "blog" }, { type: "faq" }, { type: "cta" },
];

function Hero({ d, ctx, first, seeded }: { d: Record<string, any>; ctx: BlockCtx; first: boolean; seeded: boolean }) {
  const img = d.image || d.background_image || d.image_url;
  const title: string = d.heading || d.title || ctx.settings.tagline;
  const opts = { b: ctx.branches.map((b) => ({ id: b.id, label: b.name })), p: ctx.programs.map((p) => ({ id: p.id, label: p.title })) };
  const Tag = first ? "h1" : "h2";
  const showForm = d.show_trial_form ?? !seeded; // seeded blocks opt in; hand-written/default heroes keep the form
  const primary = linkOf(d.primary_cta, d.cta_url, d.cta_label) ?? (seeded ? null : { href: "/free-trial", label: "Start free trial" });
  const secondary = linkOf(d.secondary_cta, d.secondary_url, d.secondary_label) ?? (seeded ? null : { href: "/memberships", label: "View memberships" });
  const showRating = (d.show_google_rating ?? !!showForm) && ctx.settings.rating;
  const intro = d.subheading || d.subtitle || d.description || (seeded ? "" : ctx.settings.description);
  return (
    <section className="relative isolate overflow-hidden" aria-label="Introduction">
      {/* The hero photo is decorative flourish behind the H1/CTA text, which already states the value prop in words, so it is not the LCP element:
          a CSS background-image (not an <img>) is outside LCP candidacy, letting the H1 text (ready as soon as CSS/fonts are) paint first. The
          photo is fetched at normal priority via next/image's optimizer endpoint and layers in a moment later with no layout shift (it's `inset-0`). */}
      {/* 1920, not an arbitrary width: next/image's optimizer endpoint 400s any `w` outside its configured device/image
          size lists (no custom `images.deviceSizes` is set, so the Next defaults apply — 1920 is one of them). */}
      {img ? (
        <div aria-hidden className="absolute inset-0 -z-20 bg-cover bg-center" style={{ backgroundImage: `url(${imageUrl(img, 1920, 45)})` }} />
      ) : (
        <div aria-hidden className="absolute inset-0 -z-20 bg-[radial-gradient(80%_60%_at_70%_20%,rgba(249,156,0,0.25),transparent),linear-gradient(180deg,rgb(var(--s8)),rgb(var(--s9)))]" />
      )}
      {d.video_url && <video aria-hidden src={d.video_url} poster={img || undefined} autoPlay muted loop playsInline preload="metadata" className="absolute inset-0 -z-20 h-full w-full object-cover motion-reduce:hidden" />}
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-ink-900 via-ink-900/85 to-ink-900/30" />
      <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-ink-900 to-transparent" />
      <div className={showForm ? "container-site grid min-h-[calc(100svh-6rem)] items-center gap-10 py-14 lg:grid-cols-[1.2fr_0.8fr] lg:py-20" : "container-site grid min-h-[22rem] items-center py-14 sm:min-h-[28rem] lg:py-20"}>
        {/* min-w-0: a grid item defaults to min-width:auto, so without this it refuses to shrink below the heading's
            intrinsic width and can overflow/clip at narrow viewports even with break-words on the heading itself. */}
        <div className="min-w-0">
          {(d.eyebrow || (!seeded && ctx.settings.city)) && <p className="eyebrow mb-5">{d.eyebrow || `${ctx.settings.city}'s fitness studio`}</p>}
          <Tag className="display break-words text-5xl text-white sm:text-6xl lg:text-7xl xl:text-[5.5rem]">{title}</Tag>
          {intro && <p className="mt-6 max-w-xl text-lg text-white/75">{intro}</p>}
          {(primary || secondary) && (
            <div className="mt-8 flex flex-wrap gap-3">
              {primary && <Link href={primary.href} className={buttonClass({ size: "lg" })}>{primary.label} <ArrowRight className="h-5 w-5" aria-hidden /></Link>}
              {secondary && <Link href={secondary.href} className={buttonClass({ size: "lg", variant: "outline" })}>{secondary.label}</Link>}
            </div>
          )}
          {showRating ? <p className="mt-8 flex items-center gap-2 text-sm text-white/70"><Stars value={ctx.settings.rating!} /><span><b className="text-white">{ctx.settings.rating!.toFixed(1)}</b> on Google{ctx.settings.reviewCount ? ` · ${ctx.settings.reviewCount}+ reviews` : ""}</span></p> : null}
          {showForm && <div className="mt-8"><HeroGymSwitcher /></div>}
        </div>
        {showForm && (
          <div className="glass rounded-3xl p-6 sm:p-8" id="free-trial-form">
            <h2 className="font-display text-2xl font-bold uppercase text-white">Claim your free trial</h2>
            <p className="mb-5 mt-1 text-sm text-white/60">Pick a time. We will confirm on call within the hour.</p>
            <LeadForm type="free_trial" branches={opts.b} programs={opts.p} dense whatsapp={ctx.settings.whatsapp} />
          </div>
        )}
      </div>
    </section>
  );
}

function Stats({ d, ctx }: { d: Record<string, any>; ctx: BlockCtx }) {
  const items: { value: number; label: string; suffix?: string }[] = d.items?.length ? d.items : [
    ctx.branches.length && { value: ctx.branches.length, label: "Gym locations" }, ctx.trainers.length && { value: ctx.trainers.length, label: "Expert trainers", suffix: "+" },
    ctx.programs.length && { value: ctx.programs.length, label: "Training programs" }, ctx.testimonials.length && { value: ctx.testimonials.length, label: "Member stories", suffix: "+" },
  ].filter(Boolean) as { value: number; label: string }[];
  if (!items.length) return null;
  return (
    <section aria-label="FitMindFlows in numbers" className="border-y border-white/10 bg-ink-800/60 py-10">
      <dl className="container-site grid grid-cols-2 gap-8 text-center lg:grid-cols-4">
        {items.map((s) => {
          const n = Number(String(s.value).replace(/[^\d.]/g, ""));
          return <div key={s.label} className="flex flex-col-reverse"><dt className="mt-1 text-sm uppercase tracking-widest text-white/60">{s.label}</dt><dd className="font-display text-4xl font-bold text-brand sm:text-5xl"><Counter value={n || 0} suffix={s.suffix ?? (String(s.value).match(/[^\d.,\s]+$/)?.[0] ?? "")} /></dd></div>;
        })}
      </dl>
    </section>
  );
}

function Marquee({ ctx, d }: { ctx: BlockCtx; d: Record<string, any> }) {
  const words: string[] = d.items?.length ? d.items : ctx.programs.map((p) => p.title);
  if (!words.length) return null;
  const row = [...words, ...words];
  return (
    <div aria-hidden className="overflow-hidden border-b border-white/10 bg-brand py-3 text-ink">
      <div className="flex w-max animate-marquee gap-10 whitespace-nowrap font-display text-xl font-bold uppercase tracking-tight">
        {[...row, ...row].map((w, i) => <span key={i} className="flex items-center gap-10">{w}<Star className="h-4 w-4 fill-current" /></span>)}
      </div>
    </div>
  );
}

/** Admin/seed blocks are {id, type, data:{heading, subheading, ...}}; older hand-written blocks used title/subtitle. Read the seeded names first. */
const headOf = (d: Record<string, any>) => ({ eyebrow: d.eyebrow as string | undefined, title: (d.heading || d.title) as string | undefined, subtitle: (d.subheading || d.subtitle) as string | undefined });
const linkOf = (o: unknown, url?: string, label?: string): { href: string; label: string } | null => {
  const x = (o && typeof o === "object" ? o : {}) as { href?: string; url?: string; label?: string };
  const href = x.href || x.url || url, text = x.label || label;
  return href && text ? { href, label: text } : null;
};

const viewAll = (href: string, label: string) => <Link href={href} className={buttonClass({ variant: "outline", size: "sm" })}>{label} <ArrowRight className="h-4 w-4" aria-hidden /></Link>;

export function BlockRenderer({ blocks, ctx }: { blocks: Block[]; ctx: BlockCtx }) {
  const firstHero = blocks.findIndex((b) => b.type === "hero");
  return (
    <>
      {blocks.map((b, i) => {
        const d = blockData(b);
        const h = headOf(d);
        const seeded = !!b.data;
        const key = `${b.id ?? b.type}-${i}`;
        switch (b.type) {
          case "hero": return <Hero key={key} d={d} ctx={ctx} first={i === firstHero} seeded={seeded} />;
          case "stats": return <Stats key={key} d={d} ctx={ctx} />;
          case "marquee": return <Marquee key={key} ctx={ctx} d={d} />;
          case "pillars": return <GymPillarsGrid key={key} />;
          case "training_splits": return <TrainingSplitShowcase key={key} />;
          case "journey": return <TransformationJourney key={key} />;
          case "nutrition": return <NutritionShowcase key={key} />;
          case "feature_grid": return (
            <Section key={key} eyebrow={h.eyebrow} title={h.title} subtitle={h.subtitle}>
              <Grid cols={d.items?.length === 4 ? 4 : 3}>{(d.items ?? []).map((it: any, j: number) => (
                <Reveal key={j} delay={j * 60}><div className="card-dark h-full p-6"><span className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-brand/15 text-brand"><DynIcon name={it.icon} className="h-6 w-6" /></span>
                  <h3 className="font-display text-lg font-bold text-white">{it.title || it.heading}</h3><p className="mt-2 text-sm text-white/60">{it.text || it.description}</p></div></Reveal>))}</Grid>
            </Section>);
          case "programs": {
            const featured = ctx.programs.filter((p) => p.is_featured);
            const list = (d.featured_only && featured.length ? featured : ctx.programs).slice(0, d.limit ?? 6);
            return list.length ? <Section key={key} id={`programs-${i}`} eyebrow={h.eyebrow || "Train your way"} title={h.title || "Programs built around your goals"} subtitle={h.subtitle} action={viewAll("/programs", "All programs")}><Grid>{list.map((p) => <Reveal key={p.id}><ProgramCard p={p} /></Reveal>)}</Grid></Section> : null;
          }
          case "branches": return ctx.branches.length ? (
            <Section key={key} id={`branches-${i}`} alt eyebrow={h.eyebrow || "Find your gym"} title={h.title || "Locations near you"} subtitle={h.subtitle} action={viewAll("/locations", "All locations")}><BranchFinder branches={ctx.branches} compact /></Section>) : null;
          case "plans": {
            // NB: `d.type` is the block type ("plans") once data is merged, so read the plan filter from the block's own data.
            const raw = (b.data ?? b) as Record<string, any>;
            const types: string[] = Array.isArray(raw.plan_types) ? raw.plan_types : raw.plan_type ? [raw.plan_type] : [];
            const list = ctx.plans.filter((p) => !types.length || types.includes(p.plan_type)).slice(0, d.limit ?? 4);
            return list.length ? <Section key={key} id={`plans-${i}`} eyebrow={h.eyebrow || "Memberships"} title={h.title || "Simple, honest pricing"} subtitle={h.subtitle} action={viewAll("/memberships", "Compare all plans")}><Grid cols={4} className="!grid-cols-1 sm:!grid-cols-2 lg:!grid-cols-4">{list.map((p) => <PlanCard key={p.id} p={p} />)}</Grid></Section> : null;
          }
          case "trainers": return ctx.trainers.length ? (
            <Section key={key} alt eyebrow={h.eyebrow || "Coaches"} title={h.title || "Meet your trainers"} subtitle={h.subtitle} action={viewAll("/trainers", "All trainers")}><Grid cols={4}>{ctx.trainers.slice(0, d.limit ?? 4).map((t) => <Reveal key={t.id}><TrainerCard t={t} /></Reveal>)}</Grid></Section>) : null;
          case "classes": return ctx.sessions.length ? (
            <Section key={key} eyebrow={h.eyebrow || "Class schedule"} title={h.title || "Upcoming classes"} subtitle={h.subtitle || "Book a spot in seconds."} action={viewAll("/classes", "Full schedule")}>
              <ul className="grid gap-3 md:grid-cols-2">{ctx.sessions.filter((s) => s.status !== "cancelled").slice(0, 6).map((s) => (
                <li key={s.id} className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4"><div className="w-24 shrink-0 font-display text-lg font-bold text-brand">{fmtTime(s.starts_at)}</div><div><p className="font-semibold text-white">{s.title || s.program?.title}</p><p className="text-sm text-white/60">{s.trainer?.name || s.trainer_name} {s.branch?.name ? `· ${s.branch.name}` : ""}</p></div></li>))}</ul>
            </Section>) : null;
          case "transformations": {
            const list = ctx.gallery.filter((g) => /transform/i.test(g.category ?? "")).slice(0, 4);
            return list.length ? <Section key={key} eyebrow={h.eyebrow || "Real results"} title={h.title || "Transformations"} subtitle={h.subtitle}><Grid cols={4}>{list.map((g) => <Media key={g.url} src={g.url} alt={g.alt || g.caption || "Member transformation"} ratio="aspect-[3/4]" sizes="(max-width:1024px) 50vw,25vw" />)}</Grid></Section> : null;
          }
          case "testimonials": return ctx.testimonials.length ? (
            <Section key={key} alt eyebrow={h.eyebrow || "Member love"} title={h.title || "Real stories, real results"} subtitle={h.subtitle || (d.show_google_rating !== false && ctx.settings.rating ? `${ctx.settings.rating.toFixed(1)} average on Google${ctx.settings.reviewCount ? ` from ${ctx.settings.reviewCount}+ reviews` : ""}` : undefined)}>
              <Grid>{ctx.testimonials.slice(0, d.limit ?? 6).map((t) => <Reveal key={t.id}><TestimonialCard t={t} /></Reveal>)}</Grid></Section>) : null;
          case "blog": return ctx.posts.length ? (
            <Section key={key} eyebrow={h.eyebrow || "From the blog"} title={h.title || "Train smarter"} subtitle={h.subtitle} action={viewAll("/blog", "All articles")}><Grid>{ctx.posts.map((p) => <PostCard key={p.id} p={p} />)}</Grid></Section>) : null;
          case "faq": { const faqs = (ctx.faqsByPage[String(d.page || "home")] ?? []).slice(0, d.limit ?? 10); return faqs.length ? (
            <Section key={key} id={`faq-${i}`} eyebrow={h.eyebrow || "Questions"} title={h.title || "Frequently asked questions"} subtitle={h.subtitle}><div className="mx-auto max-w-3xl"><JsonLd data={faqLd(faqs)} /><Accordion items={faqs.map((f) => ({ id: f.id, title: f.question, html: f.answer_html }))} /></div></Section>) : null; }
          case "gallery": return ctx.gallery.length ? <Section key={key} eyebrow={h.eyebrow} title={h.title || "Inside FitMindFlows"} subtitle={h.subtitle} action={viewAll("/gallery", "Full gallery")}><GalleryGrid items={ctx.gallery.slice(0, d.limit ?? 8)} /></Section> : null;
          case "richtext": { const html = d.html || d.content_html || d.content || ""; return html ? <section key={key} className="section"><div className="container-site"><div className="prose-fmf mx-auto max-w-3xl" dangerouslySetInnerHTML={{ __html: html }} /></div></section> : null; }
          case "video": { const url: string = d.url || d.video_url || ""; const yt = url.match(/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/)?.[1];
            return yt ? <Section key={key} eyebrow={h.eyebrow} title={h.title} subtitle={h.subtitle}><div className="mx-auto aspect-video max-w-4xl overflow-hidden rounded-2xl"><iframe title={h.title || "Video"} src={`https://www.youtube-nocookie.com/embed/${yt}`} loading="lazy" allowFullScreen className="h-full w-full" /></div></Section>
              : url ? <Section key={key} eyebrow={h.eyebrow} title={h.title} subtitle={h.subtitle}><video src={url} controls preload="none" className="mx-auto max-w-4xl rounded-2xl" /></Section> : null; }
          case "app_download": return (
            <Section key={key} alt eyebrow={h.eyebrow} title={h.title || "Train with the FitMindFlows app"} subtitle={h.subtitle || d.text}><div className="flex flex-wrap gap-3">{[["ios_url", "App Store"], ["android_url", "Google Play"]].map(([k, l]) => d[k] ? <a key={k} href={d[k]} rel="noopener noreferrer" className={buttonClass({ variant: "outline" })}><Download className="h-4 w-4" aria-hidden />{l}</a> : null)}
              {!d.ios_url && !d.android_url && <Link href="/account" className={buttonClass({ variant: "outline" })}>Open member dashboard <ArrowRight className="h-4 w-4" aria-hidden /></Link>}</div></Section>);
          case "cta": return (
            <section key={key} className="section"><div className="container-site"><div className="relative overflow-hidden rounded-3xl bg-brand p-8 text-ink sm:p-14">
              <div aria-hidden className="absolute -right-20 -top-20 h-72 w-72 rounded-full bg-white/20 blur-3xl" />
              <h2 className="display relative max-w-2xl text-4xl sm:text-5xl">{h.title || "Your first session is on us"}</h2><p className="relative mt-3 max-w-xl text-ink/75">{h.subtitle || d.text || "Walk in, train with a coach and see the difference. No commitment."}</p>
              {(() => { const c = linkOf(d.cta ?? d.primary_cta, d.button_url || d.cta_url, d.button_label || d.cta_label) ?? { href: "/free-trial", label: "Book free trial" };
                return <Link href={c.href} className={buttonClass({ variant: "dark", size: "lg", className: "relative mt-6 !bg-ink !text-paper" })}>{c.label} <ArrowRight className="h-5 w-5" aria-hidden /></Link>; })()}</div></div></section>);
          default: return null;
        }
      })}
    </>
  );
}
