import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock, MapPin, Navigation, Phone, Star } from "lucide-react";
import { JsonLd } from "@/components/seo/JsonLd";
import { Accordion } from "@/components/ui/Accordion";
import { buttonClass } from "@/components/ui/Button";
import { Media } from "@/components/ui/Media";
import { BranchCard, PlanCard, ProgramCard, TrainerCard } from "@/components/site/Cards";
import { DynIcon } from "@/components/site/DynIcon";
import { GalleryGrid } from "@/components/site/GalleryGrid";
import { LeadForm } from "@/components/site/LeadForm";
import { OpenNow } from "@/components/site/OpenNow";
import { Grid, PageHero, Section } from "@/components/site/Section";
import { branchOpts } from "@/components/site/opts";
import { DAYS, DAY_LABEL, fmtTime, stripHtml, telLink, waLink } from "@/lib/format";
import { branchLd, buildMetadata, faqLd } from "@/lib/seo";
import { amenityName, deriveAreas, galleryUrl, getBranch, getBranches, getFaqs, getPlans, getPrograms, getSchedule, getSettings, getTrainers, to12 } from "@/lib/site";
import type { Amenity } from "@/lib/types";

export const revalidate = 300;
export async function generateStaticParams() { return (await getBranches()).map((b) => ({ slug: b.slug })); }

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const [b, s] = await Promise.all([getBranch(slug), getSettings()]);
  if (!b) return { title: "Gym not found", robots: { index: false } };
  return buildMetadata({
    seo: b.seo, title: `${b.name} - Gym in ${b.city || s.city}`,
    description: b.description ? stripHtml(b.description) : `Train at ${b.name}, ${b.address}. Open hours, amenities, trainers, classes and a free trial pass at ${s.name}.`,
    path: `/locations/${b.slug}`, image: b.hero_image,
  });
}

export default async function BranchPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const b = await getBranch(slug);
  if (!b) notFound();
  const now = new Date(), to = new Date(now.getTime() + 7 * 864e5);
  const [s, all, trainers, plans, programs, faqs, sessions] = await Promise.all([
    getSettings(), getBranches(), getTrainers(), getPlans({ branch: slug }), getPrograms(), getFaqs("branch"),
    getSchedule({ branch: slug, from: now.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) }),
  ]);
  const localTrainers = trainers.filter((t) => !t.branch_ids?.length || t.branch_ids.includes(b.id)).slice(0, 4);
  const localPrograms = programs.filter((p) => !p.branches?.length || p.branches.some((x) => x.id === b.id || x.slug === b.slug)).slice(0, 3);
  const others = all.filter((x) => x.id !== b.id).slice(0, 3);
  const dir = b.lat != null && b.lng != null ? `https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.name} ${b.address}`)}`;
  const minPrice = plans.length ? Math.min(...plans.map((p) => p.price)) : undefined;
  const gallery = (b.gallery ?? []).map((g) => (typeof g === "string" ? { url: g } : g));
  const areas = deriveAreas([b]).slice(0, 3);
  const amen = (b.amenities ?? []).map((a) => (typeof a === "string" ? ({ name: a } as Amenity) : a));
  return (
    <>
      <JsonLd data={[branchLd(b, s, minPrice), ...(faqs.length ? [faqLd(faqs)] : [])]} />
      <div className="relative isolate overflow-hidden border-b border-white/10">
        <Media src={b.hero_image} alt={`${b.name} gym interior`} ratio="absolute inset-0" rounded="rounded-none" priority sizes="100vw" className="-z-20" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-ink-900 via-ink-900/80 to-ink-900/40" />
        <PageHero bare title={b.name} eyebrow={`${b.city || s.city} · ${b.pincode ?? ""}`} crumbs={[{ name: "Locations", path: "/locations" }, { name: b.name, path: `/locations/${b.slug}` }]}
          intro={b.description ? stripHtml(b.description).slice(0, 220) : b.address}>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <OpenNow timings={b.timings} className="text-sm" />
            {b.rating ? <span className="flex items-center gap-1 text-sm text-white/80"><Star className="h-4 w-4 fill-brand text-brand" aria-hidden /><b>{b.rating.toFixed(1)}</b>{b.review_count ? ` (${b.review_count} reviews)` : ""}</span> : null}
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href="#free-pass" className={buttonClass({ size: "lg" })}>Get free pass</a>
            <a href={telLink(b.phone || s.phone)} className={buttonClass({ size: "lg", variant: "outline" })}><Phone className="h-5 w-5" aria-hidden />Call</a>
            <a href={dir} target="_blank" rel="noopener noreferrer" className={buttonClass({ size: "lg", variant: "outline" })}><Navigation className="h-5 w-5" aria-hidden />Directions</a>
          </div>
        </PageHero>
      </div>

      <Section>
        <div className="grid gap-10 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <h2 className="h-section text-white">About this gym</h2>
            <p className="mt-4 whitespace-pre-line text-white/70">{b.description ? stripHtml(b.description) : `${b.name} is part of ${s.name}, offering personal training, group classes and strength & cardio zones in ${b.city || s.city}.`}</p>
            {amen.length > 0 && (<>
              <h2 className="mt-10 font-display text-2xl font-bold uppercase text-white">Amenities</h2>
              <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">{amen.map((a) => <li key={amenityName(a)} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-sm text-white/80"><DynIcon name={a.icon} className="h-5 w-5 shrink-0 text-brand" />{a.name}</li>)}</ul></>)}
          </div>
          <aside className="space-y-6">
            <div className="card-dark p-6">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold uppercase text-white"><Clock className="h-5 w-5 text-brand" aria-hidden />Opening hours</h2>
              <table className="mt-4 w-full text-sm"><caption className="sr-only">Opening hours</caption><tbody>
                {DAYS.map((d) => <tr key={d} className="border-b border-white/5 last:border-0"><th scope="row" className="py-2 text-left font-normal text-white/60">{DAY_LABEL[d]}</th><td className="py-2 text-right text-white">{b.timings?.[d]?.length ? b.timings[d]!.map((t) => `${to12(t.open)} - ${to12(t.close)}`).join(", ") : "Closed"}</td></tr>)}
              </tbody></table>
            </div>
            <address className="card-dark space-y-3 p-6 text-sm not-italic text-white/80">
              <p className="flex gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />{b.address}{b.pincode ? ` - ${b.pincode}` : ""}</p>
              <p><a href={telLink(b.phone || s.phone)} className="inline-block py-1 hover:text-brand">{b.phone || s.phone}</a></p>
              {(b.whatsapp || s.whatsapp) && <a href={waLink(b.whatsapp || s.whatsapp, `Hi, I am interested in ${b.name}.`)} rel="noopener noreferrer" target="_blank" className="inline-block py-1 text-brand hover:underline">Chat on WhatsApp</a>}
            </address>
          </aside>
        </div>
      </Section>

      {b.lat != null && b.lng != null && (
        <section aria-label={`Map of ${b.name}`} className="container-site pb-16">
          <iframe title={`Map showing ${b.name}`} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="h-80 w-full rounded-2xl border border-white/10 sm:h-96" src={`https://www.google.com/maps?q=${b.lat},${b.lng}&z=15&output=embed`} />
        </section>
      )}

      {gallery.length > 0 && <Section alt eyebrow="Take a look" title="Inside the gym"><GalleryGrid items={gallery.map((g) => ({ url: galleryUrl(g), alt: g.alt || `${b.name} gym photo` }))} /></Section>}
      {localPrograms.length > 0 && <Section eyebrow="Train here" title="Programs at this gym"><Grid>{localPrograms.map((p) => <ProgramCard key={p.id} p={p} />)}</Grid></Section>}
      {sessions.length > 0 && (
        <Section alt eyebrow="This week" title="Classes at this gym" action={<Link href={`/classes?branch=${b.slug}`} className={buttonClass({ variant: "outline", size: "sm" })}>Full timetable</Link>}>
          <ul className="grid gap-3 md:grid-cols-2">{sessions.filter((x) => x.status !== "cancelled").slice(0, 6).map((x) => <li key={x.id} className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4"><span className="w-24 shrink-0 font-display font-bold text-brand">{fmtTime(x.starts_at)}</span><span className="text-white">{x.title || x.program?.title}<span className="block text-sm text-white/60">{x.trainer?.name || x.trainer_name}</span></span></li>)}</ul>
        </Section>
      )}
      {plans.length > 0 && <Section eyebrow="Memberships" title="Plans at this gym" action={<Link href="/memberships" className={buttonClass({ variant: "outline", size: "sm" })}>Compare all</Link>}><Grid cols={4} className="!grid-cols-1 sm:!grid-cols-2 lg:!grid-cols-4">{plans.slice(0, 4).map((p) => <PlanCard key={p.id} p={p} />)}</Grid></Section>}
      {localTrainers.length > 0 && <Section alt eyebrow="Coaches" title="Trainers at this gym"><Grid cols={4}>{localTrainers.map((t) => <TrainerCard key={t.id} t={t} />)}</Grid></Section>}
      {faqs.length > 0 && <Section eyebrow="Questions" title={`About ${b.name}`}><div className="mx-auto max-w-3xl"><Accordion items={faqs.map((f) => ({ id: f.id, title: f.question, html: f.answer_html }))} /></div></Section>}

      <Section id="free-pass" alt eyebrow="No commitment" title={`Get your free pass to ${b.name}`}>
        <div className="mx-auto max-w-2xl glass rounded-3xl p-6 sm:p-10"><LeadForm type="free_trial" branches={branchOpts([b])} defaultBranch={b.id} whatsapp={b.whatsapp || s.whatsapp} /></div>
      </Section>

      {(others.length > 0 || areas.length > 0) && (
        <Section eyebrow="Nearby" title="Other FitMindFlows gyms">
          <Grid>{others.map((o) => <BranchCard key={o.id} b={o} />)}</Grid>
          {areas.length > 0 && <p className="mt-6 text-sm text-white/60">Also see: {areas.map((a, i) => <span key={a.slug}>{i > 0 && ", "}<Link className="text-brand hover:underline" href={`/gym-in/${a.slug}`}>Best gym in {a.name}</Link></span>)}</p>}
        </Section>
      )}
    </>
  );
}
