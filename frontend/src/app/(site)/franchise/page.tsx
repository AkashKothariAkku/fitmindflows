import type { Metadata } from "next";
import { CmsPage, cmsMetadata } from "@/components/site/CmsPage";
import { LeadForm } from "@/components/site/LeadForm";
import { Section } from "@/components/site/Section";
import { Accordion } from "@/components/ui/Accordion";
import { JsonLd } from "@/components/seo/JsonLd";
import { faqLd } from "@/lib/seo";
import { getFaqs, getSettings } from "@/lib/site";

export const revalidate = 300;
export const generateMetadata = (): Promise<Metadata> => cmsMetadata("franchise", "Gym Franchise Opportunity", "Own a FitMindFlows gym. Franchise opportunity with brand support, training, equipment guidance and marketing. Enquire today.");

export default async function FranchisePage() {
  const [s, faqs] = await Promise.all([getSettings(), getFaqs("franchise")]);
  return (
    <CmsPage slug="franchise" title="Own a FitMindFlows gym" intro="Bring a proven fitness and wellness brand to your city with full operational support."
      after={<>
        {faqs.length > 0 && <Section eyebrow="Franchise FAQ" title="Questions investors ask"><JsonLd data={faqLd(faqs)} /><div className="mx-auto max-w-3xl"><Accordion items={faqs.map((f) => ({ id: f.id, title: f.question, html: f.answer_html }))} /></div></Section>}
        <Section id="enquiry" alt eyebrow="Start the conversation" title="Franchise enquiry"><div className="mx-auto max-w-2xl glass rounded-3xl p-6 sm:p-10"><LeadForm type="franchise" extra="franchise" requireEmail showMessage submitLabel="Send enquiry" whatsapp={s.whatsapp} success="Thanks! Our franchise team will call you within one business day." /></div></Section>
      </>} />
  );
}
