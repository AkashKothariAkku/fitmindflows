import type { Metadata } from "next";
import { CmsPage, cmsMetadata } from "@/components/site/CmsPage";
import { LeadForm } from "@/components/site/LeadForm";
import { Section } from "@/components/site/Section";
import { getSettings } from "@/lib/site";

export const revalidate = 300;
export const generateMetadata = (): Promise<Metadata> => cmsMetadata("corporate", "Corporate Wellness Programs", "On-site and online corporate wellness programs for teams in Jaipur: fitness sessions, stress management, nutrition workshops and health camps.");

export default async function CorporatePage() {
  const s = await getSettings();
  return (
    <CmsPage slug="corporate" title="Corporate wellness" intro="Healthier, happier and more productive teams with on-site and online programs."
      after={<Section id="enquiry" alt eyebrow="Get a proposal" title="Talk to our corporate team"><div className="mx-auto max-w-2xl glass rounded-3xl p-6 sm:p-10"><LeadForm type="corporate" extra="company" requireEmail showMessage submitLabel="Request proposal" whatsapp={s.whatsapp} success="Our corporate team will reach out within one business day." /></div></Section>} />
  );
}
