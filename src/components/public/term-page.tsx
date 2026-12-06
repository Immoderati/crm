import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmptyState } from "./post-card";
import { Listing, ListingHeader, pageFrom } from "./listing";
import { ShareButton } from "./share";
import { getPostsByTerm, getTerm } from "@/lib/public/data";
import { cleanSlug } from "@/lib/public/params";
import { absolute, paths, plainText } from "@/lib/public/site";

type Tax = "category" | "post_tag";
const LABEL: Record<Tax, string> = { category: "Categoria", post_tag: "Tag" };
const PATH: Record<Tax, (s: string) => string> = { category: paths.category, post_tag: paths.tag };

export async function termMetadata(taxonomy: Tax, rawSlug: string): Promise<Metadata> {
  const term = await getTerm(taxonomy, cleanSlug(rawSlug));
  if (!term) return { title: "Pagina non trovata", robots: { index: false } };
  const title = taxonomy === "post_tag" ? `#${term.name}` : term.name;
  return {
    title,
    description: plainText(term.description) || `Articoli in ${title}`,
    alternates: { canonical: PATH[taxonomy](term.slug) },
    openGraph: { title, url: PATH[taxonomy](term.slug) },
  };
}

export async function TermListing({
  taxonomy,
  params,
  searchParams,
}: {
  taxonomy: Tax;
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const term = await getTerm(taxonomy, cleanSlug((await params).slug));
  if (!term) notFound();
  const page = pageFrom(await searchParams);
  const data = await getPostsByTerm(term.id, page);
  const base = PATH[taxonomy](term.slug);
  const title = taxonomy === "post_tag" ? `#${term.name}` : term.name;
  return (
    <>
      <ListingHeader eyebrow={LABEL[taxonomy]} title={
        <span className="flex items-center gap-2">
          {title}
          <ShareButton url={absolute(base)} title={`${title} su Immoderati`} />
        </span>
      }>
        {term.description ? <p>{plainText(term.description)}</p> : <p>{data.total} articoli</p>}
      </ListingHeader>
      <Listing data={data} page={page} basePath={base} empty={<EmptyState title="Nessun articolo qui, per ora." />} />
    </>
  );
}
