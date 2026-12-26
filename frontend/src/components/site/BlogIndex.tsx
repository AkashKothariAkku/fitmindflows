import Link from "next/link";
import { PostCard } from "./Cards";
import { Grid, PageHero, Section } from "./Section";
import { getBlogCategories, getPosts } from "@/lib/site";
import { cn } from "@/components/ui/cn";

const PAGE_SIZE = 9;
export async function BlogIndex({ page = 1, category, title, intro, crumbs }: {
  page?: number; category?: string; title: string; intro: string; crumbs: { name: string; path: string }[]
}) {
  const [{ items, total }, cats] = await Promise.all([getPosts({ page, page_size: PAGE_SIZE, category }), getBlogCategories()]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (n: number) => (category ? `/blog/category/${category}` : n === 1 ? "/blog" : `/blog/page/${n}`);
  const chip = (on: boolean) => cn("rounded-full border px-4 py-1.5 text-sm font-semibold", on ? "border-brand bg-brand text-ink" : "border-white/15 text-white/70 hover:border-white/40");
  return (
    <>
      <PageHero eyebrow="Blog" title={title} intro={intro} crumbs={crumbs} />
      <Section className="!pt-10" srTitle="Latest articles">
        <nav aria-label="Blog categories" className="mb-8 flex flex-wrap gap-2"><Link href="/blog" className={chip(!category)}>All</Link>{cats.map((c) => <Link key={c.slug} href={`/blog/category/${c.slug}`} className={chip(category === c.slug)}>{c.name}</Link>)}</nav>
        {items.length ? <Grid>{items.map((p, i) => <PostCard key={p.id} p={p} priority={i === 0 && page === 1} />)}</Grid> : <p className="text-white/60">No articles yet.</p>}
        {pages > 1 && !category && (
          <nav aria-label="Pagination" className="mt-10 flex justify-center gap-2">
            {Array.from({ length: pages }, (_, i) => i + 1).map((n) => <Link key={n} href={href(n)} aria-current={n === page ? "page" : undefined} className={cn("flex h-10 w-10 items-center justify-center rounded-full border text-sm font-semibold", n === page ? "border-brand bg-brand text-ink" : "border-white/15 text-white/70")}>{n}</Link>)}
          </nav>
        )}
      </Section>
    </>
  );
}
