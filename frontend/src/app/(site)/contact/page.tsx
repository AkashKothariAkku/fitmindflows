import type { Metadata } from "next";
import { Mail, MapPin, Phone } from "lucide-react";
import { JsonLd } from "@/components/seo/JsonLd";
import { BranchCard } from "@/components/site/Cards";
import { CmsPage, cmsMetadata } from "@/components/site/CmsPage";
import { LeadForm } from "@/components/site/LeadForm";
import { Grid, Section } from "@/components/site/Section";
import { branchOpts } from "@/components/site/opts";
import { telLink } from "@/lib/format";
import { abs } from "@/lib/seo";
import { getBranches, getSettings } from "@/lib/site";

export const revalidate = 300;
export const generateMetadata = (): Promise<Metadata> => cmsMetadata("contact", "Contact FitMindFlows", "Contact FitMindFlows in Jaipur. Call, WhatsApp, email or send us a message. Visit any of our gym locations.");

export default async function ContactPage() {
  const [s, branches] = await Promise.all([getSettings(), getBranches()]);
  return (
    <CmsPage slug="contact" title="Contact us" intro="Questions about memberships, training or partnerships? We usually reply within a few hours."
      after={<>
        <JsonLd data={{ "@context": "https://schema.org", "@type": "ContactPage", url: abs("/contact"), name: `Contact ${s.name}` }} />
        <Section>
          <div className="grid gap-10 lg:grid-cols-2">
            <div className="space-y-5 text-white/80">
              <h2 className="h-section text-white">Get in touch</h2>
              <p className="flex gap-3"><Phone className="mt-1 h-5 w-5 text-brand" aria-hidden /><a href={telLink(s.phone)} className="hover:text-brand">{s.phone}</a></p>
              <p className="flex gap-3"><Mail className="mt-1 h-5 w-5 text-brand" aria-hidden /><a href={`mailto:${s.email}`} className="hover:text-brand">{s.email}</a></p>
              <p className="flex gap-3"><MapPin className="mt-1 h-5 w-5 shrink-0 text-brand" aria-hidden />{s.address}</p>
            </div>
            <div className="glass rounded-3xl p-6 sm:p-8"><LeadForm type="contact" showMessage branches={branchOpts(branches)} submitLabel="Send message" whatsapp={s.whatsapp} success="Message received. We will get back to you shortly." /></div>
          </div>
        </Section>
        {branches.length > 0 && <Section alt eyebrow="Visit us" title="Our gyms"><Grid>{branches.map((b) => <BranchCard key={b.id} b={b} />)}</Grid></Section>}
      </>} />
  );
}
