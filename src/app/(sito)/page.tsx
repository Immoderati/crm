import type { Metadata } from "next";
import { Suspense } from "react";
import { Listing, NothingYet, pageFrom } from "@/components/public/listing";
import { PostGridSkeleton } from "@/components/public/post-card";
import { getLatestPosts } from "@/lib/public/data";
import { JsonLd } from "@/components/public/json-ld";
import { SITE_TAGLINE } from "@/lib/public/site";
import { canonicalPath, descriptions, organizationJsonLd, titles, websiteJsonLd } from "@/lib/public/seo";

export async function generateMetadata({ searchParams }: PageProps<"/">): Promise<Metadata> {
  const page = pageFrom(await searchParams);
  return {
    title: page > 1 ? titles.home(page) : { absolute: titles.home() },
    description: descriptions.home(),
    alternates: { canonical: canonicalPath("/", page) },
    openGraph: { url: canonicalPath("/", page) },
  };
}

const PROMISES = ["Fonti in ogni articolo", "Controllato da un revisore", "Senza account"];

async function Latest({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const page = pageFrom(await searchParams);
  const data = await getLatestPosts(page);
  return <Listing data={data} page={page} basePath="/" empty={<NothingYet />} lead />;
}

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 pb-4 sm:px-6 sm:pt-10">
      <section className="mb-8 flex flex-col gap-4 border-b pb-6 lg:flex-row lg:items-end lg:justify-between">
        <h1 className="font-display text-[28px] leading-[1.12] font-semibold tracking-[-0.02em] text-balance sm:text-[40px]">
          {SITE_TAGLINE}
        </h1>
        <ul className="flex flex-wrap gap-2" aria-label="Come lavoriamo">
          {PROMISES.map((p) => (
            <li key={p} className="rounded-full bg-foreground/[0.05] px-2.5 py-1.5 text-xs font-medium text-muted-foreground">
              {p}
            </li>
          ))}
        </ul>
      </section>
      <Suspense fallback={<PostGridSkeleton />}>
        <Latest searchParams={searchParams} />
      </Suspense>
      <JsonLd nodes={[websiteJsonLd(), organizationJsonLd()]} />
    </div>
  );
}
