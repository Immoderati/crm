// Generatori puri di sitemap (provati in tests/unit/seo.test.ts).
// - sitemap.xml: tutte le pagine pubbliche indicizzabili.
// - sitemap-news.xml: sitemap di Google News, solo articoli degli ultimi 2 giorni.

import type { MetadataRoute } from "next";
import type { IndexPost, PublicAuthor } from "./data";
import { SITE_NAME, absolute, paths } from "./site";

export function buildSitemap({
  posts,
  terms,
  authors,
}: {
  posts: IndexPost[];
  terms: { taxonomy: string; slug: string }[];
  authors: PublicAuthor[];
}): MetadataRoute.Sitemap {
  // La home cambia quando esce l'articolo più recente.
  const newest = posts.map((p) => p.modified_at ?? p.published_at).filter(Boolean).sort().at(-1);
  return [
    { url: absolute("/"), lastModified: newest ?? undefined, changeFrequency: "hourly", priority: 1 },
    ...posts.map((p) => ({
      url: absolute(paths.post(p.slug || String(p.id))),
      lastModified: p.modified_at ?? p.published_at ?? undefined,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    ...terms.map((t) => ({
      url: absolute(t.taxonomy === "category" ? paths.category(t.slug) : paths.tag(t.slug)),
      changeFrequency: "daily" as const,
      priority: t.taxonomy === "category" ? 0.6 : 0.4,
    })),
    ...authors.map((a) => ({ url: absolute(paths.author(a.slug)), changeFrequency: "weekly" as const, priority: 0.5 })),
  ];
}

export const NEWS_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;
export const NEWS_MAX = 1000;

export function xmlEscape(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

// Formato di Google: https://developers.google.com/search/docs/crawling-indexing/sitemaps/news-sitemap
// <news:name> deve essere uguale al nome della testata su Google News.
export function newsSitemapXml(posts: IndexPost[], now: Date, publication = SITE_NAME) {
  const since = now.getTime() - NEWS_WINDOW_MS;
  const recent = posts
    .filter((p) => p.published_at && new Date(p.published_at).getTime() >= since && new Date(p.published_at) <= now)
    .slice(0, NEWS_MAX);
  const urls = recent
    .map((p) =>
      [
        "<url>",
        `<loc>${xmlEscape(absolute(paths.post(p.slug || String(p.id))))}</loc>`,
        "<news:news>",
        "<news:publication>",
        `<news:name>${xmlEscape(publication)}</news:name>`,
        "<news:language>it</news:language>",
        "</news:publication>",
        `<news:publication_date>${new Date(p.published_at!).toISOString()}</news:publication_date>`,
        `<news:title>${xmlEscape(p.title || "(senza titolo)")}</news:title>`,
        "</news:news>",
        "</url>",
      ].join(""),
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${urls}
</urlset>
`;
}
