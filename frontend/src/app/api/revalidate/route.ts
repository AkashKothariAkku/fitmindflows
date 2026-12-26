import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";

/**
 * On-demand ISR. Backend (POST /admin/revalidate) calls this with header `x-revalidate-secret` (or ?secret=)
 * and body {"tags": ["branches", "branches:slug"], "paths": ["/locations"]}. With an empty body everything public is refreshed.
 */
const ALL_TAGS = ["settings", "pages", "branches", "programs", "plans", "trainers", "testimonials", "faqs", "gallery", "blog", "offers", "jobs", "classes", "sitemap", "redirects"];

export async function POST(req: NextRequest) {
  const secret = process.env.REVALIDATE_SECRET || "change-me";
  const given = req.headers.get("x-revalidate-secret") ?? req.nextUrl.searchParams.get("secret") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (given !== secret) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { tags?: string[]; paths?: string[]; resource?: string };
  const tags = body.tags?.length ? body.tags : body.resource ? [body.resource] : body.paths?.length ? [] : ALL_TAGS;
  for (const t of tags) revalidateTag(t);
  for (const p of body.paths ?? []) revalidatePath(p);
  if (tags.length === ALL_TAGS.length || tags.some((t) => ["settings", "branches", "programs", "pages", "plans"].includes(t))) {
    revalidatePath("/", "layout");
  }
  return NextResponse.json({ ok: true, tags, paths: body.paths ?? [], at: Date.now() });
}
