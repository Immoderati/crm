// SEO del sito pubblico: titoli, JSON-LD, robots.txt, sitemap e llms.txt.
import { beforeAll, describe, expect, it } from "vitest";
import type { IndexPost, PublicPost } from "@/lib/public/data";
import { AI_ANSWER_CRAWLERS, AI_TRAINING_CRAWLERS, PRIVATE_PATHS, isTruthy, robotsConfig } from "@/lib/public/crawlers";
import { llmsTxt } from "@/lib/public/llms";
import {
  DESCRIPTION_MAX,
  articleCrumbs,
  breadcrumbJsonLd,
  canonicalPath,
  clampDescription,
  descriptions,
  jsonLdGraph,
  newsArticleJsonLd,
  organizationJsonLd,
  profilePageJsonLd,
  serializeJsonLd,
  titles,
  websiteJsonLd,
} from "@/lib/public/seo";
import { NEWS_MAX, buildSitemap, newsSitemapXml } from "@/lib/public/sitemaps";

const SITE = "https://esempio.immoderati.test";

beforeAll(() => {
  process.env.NEXT_PUBLIC_SITE_URL = `${SITE}/`;
});

const post: PublicPost = {
  id: 7,
  slug: "bilancio-comunale",
  title: "Il bilancio comunale <spiegato>",
  summary: "Cosa cambia con il nuovo bilancio.",
  excerpt: "",
  content:
    "Secondo l'Istat https://www.istat.it/dati/bilancio e la Corte dei conti (https://www.corteconti.it/rel.pdf) i conti tornano. Ripetuto: https://www.istat.it/dati/bilancio",
  publishedAt: "2026-12-05T10:00:00+00:00",
  modifiedAt: "2026-12-06T09:00:00+00:00",
  readingMinutes: 1,
  author: { id: 3, slug: "mario-rossi", name: "Mario Rossi" },
  categories: [{ taxonomy: "category", slug: "politica", name: "Politica" }],
  tags: [{ taxonomy: "post_tag", slug: "conti", name: "conti" }],
  cover: null,
};

describe("titoli, descrizioni e canonici", () => {
  it("descrizione al massimo 155 caratteri, senza link, tagliata su una parola", () => {
    const long = `${"parola ".repeat(60)} https://x.it`;
    const d = clampDescription(long);
    expect(d.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(d.endsWith("…")).toBe(true);
    expect(d).not.toMatch(/https?:/);
    expect(clampDescription("breve")).toBe("breve");
  });

  it("modelli per tipo di pagina, in italiano, con la pagina dell'elenco", () => {
    expect(titles.category("Politica")).toBe("Politica: articoli e analisi con le fonti");
    expect(titles.tag("conti", 3)).toBe("#conti: tutti gli articoli (pagina 3)");
    expect(titles.author("Mario Rossi")).toBe("Mario Rossi, autore");
    expect(titles.home(2)).toBe("Ultimi articoli, pagina 2");
    expect(descriptions.author("Mario Rossi", 4)).toContain("4 articoli");
    expect(descriptions.category("Politica", "")).toContain("Politica");
  });

  it("le pagine 2+ di un elenco hanno il proprio canonico", () => {
    expect(canonicalPath("/categoria/politica")).toBe("/categoria/politica");
    expect(canonicalPath("/categoria/politica", 1)).toBe("/categoria/politica");
    expect(canonicalPath("/", 2)).toBe("/?pagina=2");
    expect(canonicalPath("/cerca?q=a", 2)).toBe("/cerca?q=a&pagina=2");
  });
});

describe("JSON-LD", () => {
  it("NewsArticle completo: autore con url, editore, date ISO con fuso, immagine, fonti", () => {
    const a = newsArticleJsonLd(post);
    expect(a["@type"]).toBe("NewsArticle");
    expect(a.url).toBe(`${SITE}/a/bilancio-comunale`);
    expect(a.datePublished).toBe(post.publishedAt);
    expect(a.dateModified).toBe(post.modifiedAt);
    expect(a.author).toEqual([
      expect.objectContaining({ "@type": "Person", name: "Mario Rossi", url: `${SITE}/autore/mario-rossi` }),
    ]);
    expect(a.publisher).toEqual({ "@id": `${SITE}/#organizzazione` });
    expect(a.image).toEqual([`${SITE}/a/bilancio-comunale/opengraph-image`]);
    // Le fonti: senza doppioni, nell'ordine del testo.
    expect(a.citation).toEqual([
      { "@type": "CreativeWork", url: "https://www.istat.it/dati/bilancio", name: "istat.it" },
      { "@type": "CreativeWork", url: "https://www.corteconti.it/rel.pdf", name: "corteconti.it" },
    ]);
    expect(a.articleSection).toEqual(["Politica"]);
    expect(a.inLanguage).toBe("it-IT");
  });

  it("la copertina viene prima dell'anteprima generata; senza autore l'autore è la testata", () => {
    const a = newsArticleJsonLd({ ...post, author: null, cover: { url: "https://img.it/c.jpg", alt: "" } });
    expect(a.image).toEqual(["https://img.it/c.jpg", `${SITE}/a/bilancio-comunale/opengraph-image`]);
    expect(a.author).toEqual([{ "@id": `${SITE}/#organizzazione` }]);
  });

  it("titolo troppo lungo accorciato a 110 caratteri", () => {
    const a = newsArticleJsonLd({ ...post, title: "x".repeat(200) });
    expect(String(a.headline).length).toBe(110);
  });

  it("BreadcrumbList con posizioni e URL assoluti", () => {
    expect(breadcrumbJsonLd(articleCrumbs(post))).toEqual({
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${SITE}/` },
        { "@type": "ListItem", position: 2, name: "Politica", item: `${SITE}/categoria/politica` },
        { "@type": "ListItem", position: 3, name: post.title, item: `${SITE}/a/bilancio-comunale` },
      ],
    });
  });

  it("WebSite con SearchAction, Organization con logo, ProfilePage con Person", () => {
    const w = websiteJsonLd() as { potentialAction: { target: { urlTemplate: string } } };
    expect(w.potentialAction.target.urlTemplate).toBe(`${SITE}/cerca?q={search_term_string}`);
    expect(organizationJsonLd()).toMatchObject({ name: "Immoderati", logo: { url: `${SITE}/logo.png` } });
    expect(profilePageJsonLd(post.author!)).toMatchObject({
      "@type": "ProfilePage",
      mainEntity: { "@type": "Person", name: "Mario Rossi" },
    });
  });

  it("il grafo toglie i campi vuoti e lo script non si può chiudere dal testo", () => {
    const g = jsonLdGraph([newsArticleJsonLd({ ...post, tags: [], content: "nessun link" })]);
    const node = g["@graph"][0] as Record<string, unknown>;
    expect(g["@context"]).toBe("https://schema.org");
    expect(node).not.toHaveProperty("keywords");
    expect(node).not.toHaveProperty("citation");
    const json = serializeJsonLd(jsonLdGraph([{ name: "</script><script>alert(1)</script>" }]));
    expect(json).not.toContain("</script>");
    expect(JSON.parse(json)["@graph"][0].name).toBe("</script><script>alert(1)</script>");
  });
});

describe("robots.txt", () => {
  const sitemaps = [`${SITE}/sitemap.xml`, `${SITE}/sitemap-news.xml`];

  it("predefinito: tutti ammessi, area redazione esclusa, sitemap elencate", () => {
    const r = robotsConfig({ sitemaps });
    expect(r.sitemap).toEqual(sitemaps);
    expect(r.rules).toEqual([{ userAgent: "*", allow: "/", disallow: PRIVATE_PATHS }]);
    for (const p of ["/articoli", "/revisione", "/utenti", "/login", "/api"]) expect(PRIVATE_PATHS).toContain(p);
  });

  it("con il blocco dell'addestramento IA, solo i crawler di addestramento sono esclusi", () => {
    const r = robotsConfig({ sitemaps, blockAiTraining: true });
    const rules = r.rules as { userAgent: string | string[]; disallow?: string | string[] }[];
    expect(rules).toHaveLength(2);
    expect(rules[1]).toEqual({ userAgent: AI_TRAINING_CRAWLERS, disallow: "/" });
    // I motori di risposta (che citano e portano lettori) restano ammessi.
    for (const bot of AI_ANSWER_CRAWLERS) expect(AI_TRAINING_CRAWLERS).not.toContain(bot);
    expect(AI_TRAINING_CRAWLERS).not.toContain("Googlebot");
  });

  it("interruttore da variabile d'ambiente", () => {
    expect(isTruthy("1")).toBe(true);
    expect(isTruthy("sì")).toBe(true);
    expect(isTruthy("")).toBe(false);
    expect(isTruthy(undefined)).toBe(false);
    expect(isTruthy("0")).toBe(false);
  });
});

const idx = (over: Partial<IndexPost>): IndexPost => ({
  id: 1,
  slug: "a",
  title: "A",
  published_at: "2026-12-06T08:00:00Z",
  modified_at: null,
  ...over,
});

describe("sitemap", () => {
  it("home, articoli, categorie, tag e autori con URL assoluti", () => {
    const s = buildSitemap({
      posts: [idx({ slug: "uno", modified_at: "2026-12-06T09:00:00Z" }), idx({ id: 2, slug: "", published_at: "2026-11-01T00:00:00Z" })],
      terms: [
        { taxonomy: "category", slug: "politica" },
        { taxonomy: "post_tag", slug: "conti" },
      ],
      authors: [{ id: 3, slug: "mario-rossi", name: "Mario Rossi" }],
    });
    expect(s.map((e) => e.url)).toEqual([
      `${SITE}/`,
      `${SITE}/a/uno`,
      `${SITE}/a/2`,
      `${SITE}/categoria/politica`,
      `${SITE}/tag/conti`,
      `${SITE}/autore/mario-rossi`,
    ]);
    expect(s[0].lastModified).toBe("2026-12-06T09:00:00Z");
    expect(s[1].lastModified).toBe("2026-12-06T09:00:00Z");
  });

  it("Google News: solo ultimi 2 giorni, campi obbligatori, testo escapato", () => {
    const now = new Date("2026-12-06T12:00:00Z");
    const xml = newsSitemapXml(
      [
        idx({ slug: "nuovo", title: "Conti & <bilanci>", published_at: "2026-12-06T08:00:00Z" }),
        idx({ id: 2, slug: "ieri", published_at: "2026-12-04T13:00:00Z" }),
        idx({ id: 3, slug: "vecchio", published_at: "2026-12-03T11:00:00Z" }),
        idx({ id: 4, slug: "futuro", published_at: "2026-12-07T08:00:00Z" }),
        idx({ id: 5, slug: "senza-data", published_at: null }),
      ],
      now,
    );
    expect(xml).toContain('xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"');
    expect(xml).toContain(`<loc>${SITE}/a/nuovo</loc>`);
    expect(xml).toContain(`<loc>${SITE}/a/ieri</loc>`);
    expect(xml).not.toContain("vecchio");
    expect(xml).not.toContain("futuro");
    expect(xml).not.toContain("senza-data");
    expect(xml).toContain("<news:name>Immoderati</news:name>");
    expect(xml).toContain("<news:language>it</news:language>");
    expect(xml).toContain("<news:publication_date>2026-12-06T08:00:00.000Z</news:publication_date>");
    expect(xml).toContain("<news:title>Conti &amp; &lt;bilanci&gt;</news:title>");
  });

  it("Google News: al massimo 1000 articoli", () => {
    const now = new Date("2026-12-06T12:00:00Z");
    const many = Array.from({ length: 1200 }, (_, i) => idx({ id: i + 1, slug: `n${i}` }));
    expect(newsSitemapXml(many, now).match(/<news:news>/g)).toHaveLength(NEWS_MAX);
  });
});

describe("llms.txt", () => {
  it("titolo, descrizione, indici e articoli recenti con link canonici", () => {
    const txt = llmsTxt([idx({ slug: "uno", title: "Primo [articolo]" })]);
    expect(txt.startsWith("# Immoderati\n")).toBe(true);
    expect(txt).toContain(`- [Primo articolo](${SITE}/a/uno)`);
    expect(txt).toContain(`${SITE}/sitemap.xml`);
  });
});
