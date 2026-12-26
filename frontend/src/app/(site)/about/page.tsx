import type { Metadata } from "next";
import { CmsPage, cmsMetadata } from "@/components/site/CmsPage";
import { TrainerCard } from "@/components/site/Cards";
import { Grid, Section } from "@/components/site/Section";
import { getSettings, getTrainers } from "@/lib/site";

export const revalidate = 300;
export const generateMetadata = (): Promise<Metadata> => cmsMetadata("about", "About FitMindFlows", "The story behind FitMindFlows: a Jaipur fitness and mental wellness studio built on coaching, community and consistency.");

export default async function AboutPage() {
  const [s, trainers] = await Promise.all([getSettings(), getTrainers()]);
  return (
    <CmsPage slug="about" title={`About ${s.name}`} intro={s.description}
      after={trainers.length > 0 ? <Section alt eyebrow="The team" title="People behind the brand"><Grid cols={4}>{trainers.slice(0, 4).map((t) => <TrainerCard key={t.id} t={t} />)}</Grid></Section> : null} />
  );
}
