import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/seo/JsonLd";
import { CalorieCalculator } from "@/components/site/Calculators";
import { PageHero, Section } from "@/components/site/Section";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({ title: "Calorie Calculator", description: "Free daily calorie calculator using the Mifflin-St Jeor equation. Find your maintenance calories and targets for fat loss or muscle gain.", path: "/tools/calorie-calculator" });
export default function CaloriePage() {
  return (
    <>
      <JsonLd data={{ "@context": "https://schema.org", "@type": "WebApplication", name: "Calorie Calculator", applicationCategory: "HealthApplication", operatingSystem: "Any", offers: { "@type": "Offer", price: 0, priceCurrency: "INR" } }} />
      <PageHero eyebrow="Free tool" title="Calorie calculator" intro="Estimate how much energy your body needs each day." crumbs={[{ name: "Tools", path: "/tools" }, { name: "Calorie calculator", path: "/tools/calorie-calculator" }]} />
      <Section className="!pt-10"><CalorieCalculator />
        <div className="prose-fmf mt-12 max-w-2xl"><h2>How it works</h2><p>We estimate your basal metabolic rate with the Mifflin-St Jeor equation and multiply by an activity factor to get maintenance calories. Eat about 500 kcal less for gradual fat loss, or 300 kcal more to gain muscle.</p>
          <p>Need help with meals? Explore our <Link href="/programs">nutrition programs</Link> or check your <Link href="/tools/bmi-calculator">BMI</Link>.</p></div></Section>
    </>
  );
}
