import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/seo/JsonLd";
import { BmiCalculator } from "@/components/site/Calculators";
import { PageHero, Section } from "@/components/site/Section";
import { buildMetadata, faqLd } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({ title: "BMI Calculator", description: "Free BMI calculator. Enter your height and weight to see your body mass index, weight category and simple next steps for your fitness goals.", path: "/tools/bmi-calculator" });
const faqs = [
  { id: "1", question: "What is a healthy BMI?", answer_html: "A BMI between 18.5 and 24.9 is generally considered a healthy weight range for adults." },
  { id: "2", question: "Is BMI accurate for athletes?", answer_html: "BMI does not distinguish muscle from fat, so very muscular people can be classed as overweight. Use it as a starting point, not a verdict." },
];
export default function BmiPage() {
  return (
    <>
      <JsonLd data={[faqLd(faqs), { "@context": "https://schema.org", "@type": "WebApplication", name: "BMI Calculator", applicationCategory: "HealthApplication", operatingSystem: "Any", offers: { "@type": "Offer", price: 0, priceCurrency: "INR" } }]} />
      <PageHero eyebrow="Free tool" title="BMI calculator" intro="Check your body mass index in seconds." crumbs={[{ name: "Tools", path: "/tools" }, { name: "BMI calculator", path: "/tools/bmi-calculator" }]} />
      <Section className="!pt-10"><BmiCalculator />
        <div className="prose-fmf mt-12 max-w-2xl"><h2>Understanding your BMI</h2><p>BMI is weight divided by height squared. Under 18.5 is underweight, 18.5 to 24.9 healthy, 25 to 29.9 overweight, and 30 or above obese. It is a screening tool: waist size, muscle mass and lifestyle matter too.</p>
          <p>Want a plan built around your number? <Link href="/free-trial">Book a free assessment</Link> or try the <Link href="/tools/calorie-calculator">calorie calculator</Link>.</p></div></Section>
    </>
  );
}
