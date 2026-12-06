import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EmptyState, PostGridSkeleton } from "@/components/public/post-card";
import { Listing, pageFrom } from "@/components/public/listing";
import { ShareButton } from "@/components/public/share";
import { getAuthor, getPostsByAuthor } from "@/lib/public/data";
import { cleanSlug } from "@/lib/public/params";
import { absolute, paths } from "@/lib/public/site";
import { initials } from "@/lib/utils";

export async function generateMetadata({ params }: PageProps<"/autore/[slug]">): Promise<Metadata> {
  const author = await getAuthor(cleanSlug((await params).slug));
  if (!author) return { title: "Autore non trovato", robots: { index: false } };
  return {
    title: author.name,
    description: `Gli articoli di ${author.name} su Immoderati`,
    alternates: { canonical: paths.author(author.slug) },
    openGraph: { type: "profile", title: author.name, url: paths.author(author.slug) },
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
      <div className="mb-8 flex items-center gap-4">
        <span aria-hidden className="flex size-16 items-center justify-center rounded-full bg-brand text-xl font-bold text-brand-foreground">
          {initials(author.name)}
        </span>
        <div>
          <p className="text-xs font-semibold tracking-[0.14em] text-brand uppercase">Autore</p>
          <h1 className="flex items-center gap-2 text-3xl font-semibold tracking-tight">
            {author.name}
            <ShareButton url={absolute(base)} title={`Gli articoli di ${author.name}`} />
          </h1>
          <p className="text-sm text-muted-foreground">{data.total} articoli pubblicati</p>
        </div>
      </div>
      <Listing data={data} page={page} basePath={base} empty={<EmptyState title="Nessun articolo pubblicato, per ora." />} />
    </>
  );
}

export default function Page(props: PageProps<"/autore/[slug]">) {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 sm:pt-12">
      <Suspense fallback={<PostGridSkeleton />}>
        <AuthorPage {...props} />
      </Suspense>
    </div>
  );
}
