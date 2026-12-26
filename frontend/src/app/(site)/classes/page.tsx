import type { Metadata } from "next";
import { ClassSchedule } from "@/components/site/ClassSchedule";
import { PageHero, Section } from "@/components/site/Section";
import { buildMetadata } from "@/lib/seo";
import { fmtDate, fmtTime } from "@/lib/format";
import { getBranches, getPage, getPrograms, getSchedule } from "@/lib/site";
import type { ClassSession } from "@/lib/types";

export const revalidate = 300;
export async function generateMetadata(): Promise<Metadata> {
  const p = await getPage("classes");
  return buildMetadata({ seo: p?.seo, title: "Class Schedule & Booking", description: "Book group classes at FitMindFlows: HIIT, strength, yoga, zumba and more. Filter by branch, day and program and reserve your spot online.", path: "/classes" });
}

const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);

/** Crawlable, JS-free timetable for the whole week (the interactive widget above only shows the selected day). */
function WeekOverview({ sessions, days }: { sessions: ClassSession[]; days: Date[] }) {
  return (
    <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
      {days.map((d) => {
        const list = sessions.filter((s) => s.status !== "cancelled" && ymd(new Date(s.starts_at)) === ymd(d)).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
        return (
          <div key={ymd(d)} className="card-dark p-5">
            <h3 className="font-display text-lg font-bold text-white">{fmtDate(d, { weekday: "long", day: "numeric", month: "short" })}</h3>
            {list.length ? (
              <ul className="mt-3 space-y-2 text-sm">
                {list.map((s) => <li key={s.id} className="flex justify-between gap-3 text-white/80"><span>{s.title || s.program?.title}{s.trainer?.name || s.trainer_name ? ` with ${s.trainer?.name || s.trainer_name}` : ""}</span><span className="shrink-0 text-white/60">{fmtTime(s.starts_at)}</span></li>)}
              </ul>
            ) : <p className="mt-3 text-sm text-white/60">No classes scheduled.</p>}
          </div>
        );
      })}
    </div>
  );
}

export default async function ClassesPage() {
  const [branches, programs] = await Promise.all([getBranches(), getPrograms()]);
  const startDate = ymd(new Date());
  const days = Array.from({ length: 7 }, (_, i) => new Date(new Date(`${startDate}T12:00:00+05:30`).getTime() + i * 864e5));
  const first = branches[0];
  const sessions = await getSchedule({ branch: first?.slug, from: ymd(days[0]), to: ymd(days[6]) });
  return (
    <>
      <PageHero eyebrow="Timetable" title="Class schedule & booking" intro="Choose your branch, pick a day and reserve a spot. Members can book and cancel online." crumbs={[{ name: "Classes", path: "/classes" }]} />
      <Section className="!pt-10" srTitle="Book a class">
        <ClassSchedule branches={branches.map((b) => ({ id: b.id, slug: b.slug, name: b.name }))} programs={programs.map((p) => ({ id: p.id, title: p.title }))} initialBranch={first?.slug} initial={sessions} startDate={startDate} />
      </Section>
      <Section alt eyebrow="This week" title={first ? `Weekly timetable${first.name ? ` at ${first.name}` : ""}` : "Weekly timetable"} subtitle="Every class scheduled over the next seven days. Use the schedule above to filter by branch or program and to book.">
        <WeekOverview sessions={sessions} days={days} />
      </Section>
    </>
  );
}
