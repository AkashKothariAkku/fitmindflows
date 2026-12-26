import type { Metadata } from "next";
import { ResourceView } from "@/components/admin/RouteViews";
import { RESOURCES } from "@/lib/admin/resources";

/**
 * Unknown resources must be a real HTTP 404. The panel layout is a client component that renders nothing but a spinner while
 * auth loads, so a notFound() thrown inside the page would never reach the HTML render (status would stay 200). Instead the
 * router itself rejects every param that is not pre-declared here.
 */
export const dynamicParams = false;
export function generateStaticParams() { return Object.keys(RESOURCES).map((resource) => ({ resource })); }
export async function generateMetadata({ params }: { params: Promise<{ resource: string }> }): Promise<Metadata> {
  const { resource } = await params;
  return { title: RESOURCES[resource]?.label ?? "Not found" };
}
export default async function Page({ params }: { params: Promise<{ resource: string }> }) {
  const { resource } = await params;
  return <ResourceView resource={resource} />;
}
