import type { MetadataRoute } from "next";
import { getAllPostsForIndex, getIndexAuthors, getIndexTerms } from "@/lib/public/data";
import { absolute, paths } from "@/lib/public/site";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [posts, terms, authors] = await Promise.all([getAllPostsForIndex(), getIndexTerms(), getIndexAuthors()]);
  return [
    { url: absolute("/"), changeFrequency: "hourly", priority: 1 },
    ...posts.map((p) => ({
      url: absolute(paths.post(p.slug || String(p.id))),
      lastModified: p.modified_at ?? p.published_at ?? undefined,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    ...terms.map((t) => ({
      url: absolute(t.taxonomy === "category" ? paths.category(t.slug) : paths.tag(t.slug)),
      changeFrequency: "daily" as const,
      priority: 0.5,
    })),
    ...authors.map((a) => ({ url: absolute(paths.author(a.slug)), changeFrequency: "weekly" as const, priority: 0.4 })),
  ];
}
