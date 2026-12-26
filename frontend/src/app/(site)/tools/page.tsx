import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Calculator, Flame } from "lucide-react";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageHero, Section } from "@/components/site/Section";
import { abs, buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Free Fitness Tools & Calculators",
  description: "Free fitness calculators from FitMindFlows: check your BMI and estimate your daily calorie needs, then turn the numbers into a plan with a coach.",
  path: "/tools",
});

const TOOLS = [
  { href: "/tools/bmi-calculator", title: "BMI calculator", text: "Enter your height and weight to see your body mass index and weight category.", icon: Calculator },
  { href: "/tools/calorie-calculator", title: "Calorie calculator", text: "Estimate the calories your body needs each day for maintenance, fat loss or muscle gain.", icon: Flame },
];

export default function ToolsIndex() {
  return (
    <>
      <JsonLd data={{ "@context": "https://schema.org", "@type": "ItemList", itemListElement: TOOLS.map((t, i) => ({ "@type": "ListItem", position: i + 1, url: abs(t.href), name: t.title })) }} />
      <PageHero eyebrow="Free tools" title="Fitness tools & calculators" intro="Quick, free calculators to understand your numbers before you start training." crumbs={[{ name: "Tools", path: "/tools" }]} />
      <Section className="!pt-10" srTitle="Available tools">
        <ul className="grid gap-5 sm:grid-cols-2">
          {TOOLS.map((t) => (
            <li key={t.href}>
              <Link href={t.href} className="card-dark group flex h-full flex-col p-6">
                <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-brand/15 text-brand"><t.icon className="h-6 w-6" aria-hidden /></span>
                <h3 className="font-display text-xl font-bold text-white">{t.title}</h3>
                <p className="mt-2 flex-1 text-sm text-white/60">{t.text}</p>
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand">Open calculator <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" aria-hidden /></span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
