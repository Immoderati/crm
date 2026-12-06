import type { MetadataRoute } from "next";
import { getAllPostsForIndex, getIndexAuthors, getIndexTerms } from "@/lib/public/data";
import { buildSitemap } from "@/lib/public/sitemaps";

// /sitemap.xml: tutte le pagine pubbliche (generatore in lib/public/sitemaps.ts).
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [posts, terms, authors] = await Promise.all([getAllPostsForIndex(), getIndexTerms(), getIndexAuthors()]);
  return buildSitemap({ posts, terms, authors });
}
