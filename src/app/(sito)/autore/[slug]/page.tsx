import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EmptyState, PostGridSkeleton } from "@/components/public/post-card";
import { Listing, pageFrom } from "@/components/public/listing";
import { ShareButton } from "@/components/public/share";
import { getAuthor, getPostsByAuthor } from "@/lib/public/data";
import { cleanSlug } from "@/lib/public/params";
import { absolute, paths } from "@/lib/public/site";
import { JsonLd } from "@/components/public/json-ld";
import { breadcrumbJsonLd, canonicalPath, descriptions, profilePageJsonLd, titles } from "@/lib/public/seo";
import { initials } from "@/lib/utils";

export async function generateMetadata({ params, searchParams }: PageProps<"/autore/[slug]">): Promise<Metadata> {
  const author = await getAuthor(cleanSlug((await params).slug));
  if (!author) return { title: "Autore non trovato", robots: { index: false } };
  const page = pageFrom(await searchParams);
  const { total } = await getPostsByAuthor(author.id, 1);
  const url = canonicalPath(paths.author(author.slug), page);
  const title = titles.author(author.name, page);
  const description = descriptions.author(author.name, total);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "profile", title, description, url },
  };
}

async function AuthorPage({ params, searchParams }: PageProps<"/autore/[slug]">) {
  const author = await getAuthor(cleanSlug((await params).slug));
  if (!author) notFound();
  const page = pageFrom(await searchParams);
  const data = await getPostsByAuthor(author.id, page);
  const base = paths.author(author.slug);
  return (
    <>
      <div className="mb-10 flex items-center gap-4 border-b pb-6">
        <span aria-hidden className="flex size-16 items-center justify-center rounded-full bg-brand text-xl font-bold text-brand-foreground">
          {initials(author.name)}
        </span>
        <div>
          <p className="text-xs font-bold tracking-[0.14em] text-brand uppercase">Autore</p>
          <h1 className="flex items-center gap-2 font-display text-4xl font-semibold tracking-[-0.02em]">
            {author.name}
            <ShareButton url={absolute(base)} title={`Gli articoli di ${author.name}`} />
          </h1>
          <p className="text-sm text-muted-foreground">{data.total} articoli pubblicati</p>
        </div>
      </div>
      <Listing data={data} page={page} basePath={base} empty={<EmptyState title="Nessun articolo pubblicato, per ora." />} />
      <JsonLd
        nodes={[
          profilePageJsonLd(author),
          breadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: author.name, path: base },
          ]),
        ]}
      />
    </>
  );
}

export default function Page(props: PageProps<"/autore/[slug]">) {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 sm:pt-10">
      <Suspense fallback={<PostGridSkeleton />}>
        <AuthorPage {...props} />
      </Suspense>
    </div>
  );
}
