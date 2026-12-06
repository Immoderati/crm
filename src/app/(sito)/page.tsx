import type { Metadata } from "next";
import { Suspense } from "react";
import { Listing, NothingYet, pageFrom } from "@/components/public/listing";
import { PostGridSkeleton } from "@/components/public/post-card";
import { getLatestPosts } from "@/lib/public/data";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/public/site";

export const metadata: Metadata = {
  title: { absolute: `${SITE_NAME} · ${SITE_TAGLINE}` },
  description: SITE_TAGLINE,
  alternates: { canonical: "/" },
};

async function Latest({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const page = pageFrom(await searchParams);
  const data = await getLatestPosts(page);
  return <Listing data={data} page={page} basePath="/" empty={<NothingYet />} featureFirst />;
}

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 pb-4 sm:px-6 sm:pt-12">
      <section className="mb-8 flex flex-col gap-3 sm:mb-10">
        <p className="text-xs font-semibold tracking-[0.14em] text-brand uppercase">Ultimi articoli</p>
        <h1 className="max-w-3xl text-[28px] leading-tight font-semibold tracking-tight text-balance sm:text-5xl">
          {SITE_TAGLINE}
        </h1>
        <p className="max-w-2xl text-muted-foreground">
          Ogni articolo mostra le sue fonti. Se ti è utile, condividilo: basta un tocco.
        </p>
      </section>
      <Suspense fallback={<PostGridSkeleton />}>
        <Latest searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
