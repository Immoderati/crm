// SEO del sito pubblico: modelli di titoli e descrizioni, URL canonici e dati
// strutturati JSON-LD (schema.org). Solo funzioni pure: si provano in
// tests/unit/seo.test.ts. Ogni URL assoluto passa da absolute() (site.ts),
// quindi tutto segue l'unica impostazione NEXT_PUBLIC_SITE_URL.

import type { PublicAuthor, PublicPost, PublicTerm } from "./data";
import { SITE_NAME, SITE_TAGLINE, absolute, extractSources, paths, plainText } from "./site";

export const SITE_LANGUAGE = "it-IT";
export const SITE_DESCRIPTION =
  "Immoderati: notizie e analisi in italiano. Ogni articolo mostra le sue fonti, con i link, e la data dell'ultimo aggiornamento.";

// Google taglia la descrizione nei risultati intorno ai 150-160 caratteri.
export const DESCRIPTION_MAX = 155;

export function clampDescription(text: string, max = DESCRIPTION_MAX) {
  const clean = plainText(text).replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.–-]+$/, "")}…`;
}

// ---- Titoli e descrizioni per tipo di pagina (il layout aggiunge " · Immoderati")

export const titles = {
  home: (page = 1) => (page > 1 ? `Ultimi articoli, pagina ${page}` : `${SITE_NAME} · ${SITE_TAGLINE}`),
  category: (name: string, page = 1) => withPage(`${name}: articoli e analisi con le fonti`, page),
  tag: (name: string, page = 1) => withPage(`#${name}: tutti gli articoli`, page),
  author: (name: string, page = 1) => withPage(`${name}, autore`, page),
};

function withPage(title: string, page: number) {
  return page > 1 ? `${title} (pagina ${page})` : title;
}

export const descriptions = {
  home: () => SITE_DESCRIPTION,
  category: (name: string, description?: string | null) =>
    clampDescription(description?.trim() || `Gli articoli di ${SITE_NAME} su ${name}, ognuno con le sue fonti verificabili.`),
  tag: (name: string, description?: string | null) =>
    clampDescription(description?.trim() || `Tutti gli articoli di ${SITE_NAME} con il tag ${name}, con le fonti citate.`),
  author: (name: string, total?: number) =>
    clampDescription(
      `${name} scrive per ${SITE_NAME}${total ? `: ${total === 1 ? "1 articolo" : `${total} articoli`}` : ""}, ognuno con le sue fonti.`,
    ),
  article: (post: Pick<PublicPost, "summary">) => clampDescription(post.summary),
};

// URL canonico: le pagine 2, 3, ... di un elenco hanno il proprio canonico
// (indicazione di Google: non puntare tutte le pagine alla prima).
export function canonicalPath(path: string, page = 1) {
  if (page <= 1) return path;
  return `${path}${path.includes("?") ? "&" : "?"}pagina=${page}`;
}

// ---- JSON-LD

type Json = Record<string, unknown>;

const ORG_ID = () => absolute("/#organizzazione");
const SITE_ID = () => absolute("/#sito");

export function organizationJsonLd(): Json {
  return {
    "@type": "NewsMediaOrganization",
    "@id": ORG_ID(),
    name: SITE_NAME,
    url: absolute("/"),
    logo: { "@type": "ImageObject", url: absolute("/logo.png"), width: 512, height: 512 },
    description: SITE_DESCRIPTION,
  };
}

// SearchAction: Google non mostra più la casella di ricerca nei risultati
// (novembre 2024) ma il tipo resta valido per schema.org e altri motori.
export function websiteJsonLd(): Json {
  return {
    "@type": "WebSite",
    "@id": SITE_ID(),
    url: absolute("/"),
    name: SITE_NAME,
    description: SITE_DESCRIPTION,
    inLanguage: SITE_LANGUAGE,
    publisher: { "@id": ORG_ID() },
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${absolute("/cerca")}?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
}

export type Crumb = { name: string; path: string };

export function breadcrumbJsonLd(crumbs: Crumb[]): Json {
  return {
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.name,
      item: absolute(c.path),
    })),
  };
}

export function personJsonLd(author: PublicAuthor): Json {
  return {
    "@type": "Person",
    "@id": absolute(`${paths.author(author.slug)}#persona`),
    name: author.name,
    url: absolute(paths.author(author.slug)),
  };
}

export function articleCrumbs(post: Pick<PublicPost, "title" | "slug" | "categories">): Crumb[] {
  const first: PublicTerm | undefined = post.categories[0];
  return [
    { name: "Home", path: "/" },
    ...(first ? [{ name: first.name, path: paths.category(first.slug) }] : []),
    { name: post.title, path: paths.post(post.slug) },
  ];
}

// L'articolo: NewsArticle con autore, editore, date, immagine e fonti.
// Le fonti (i link del testo) vanno in "citation": è il nostro tratto
// distintivo e schema.org lo prevede per Article (CreativeWork.citation).
export function newsArticleJsonLd(post: PublicPost): Json {
  const url = absolute(paths.post(post.slug));
  const sources = extractSources(post.content);
  const words = plainText(post.content).split(/\s+/).filter(Boolean).length;
  // Immagine: la copertina se c'è, sempre anche l'anteprima social 1200×630
  // generata dal sito (Google chiede immagini di almeno 50.000 pixel).
  const images = [
    ...(post.cover ? [post.cover.url] : []),
    absolute(`${paths.post(post.slug)}/opengraph-image`),
  ];
  return {
    "@type": "NewsArticle",
    "@id": `${url}#articolo`,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    url,
    headline: post.title.length > 110 ? `${post.title.slice(0, 109)}…` : post.title,
    description: descriptions.article(post),
    inLanguage: SITE_LANGUAGE,
    datePublished: post.publishedAt ?? undefined,
    dateModified: post.modifiedAt ?? post.publishedAt ?? undefined,
    author: post.author ? [personJsonLd(post.author)] : [{ "@id": ORG_ID() }],
    publisher: { "@id": ORG_ID() },
    isPartOf: { "@id": SITE_ID() },
    image: images,
    articleSection: post.categories.map((c) => c.name),
    keywords: post.tags.map((t) => t.name),
    wordCount: words,
    isAccessibleForFree: true,
    citation: sources.map((s) => ({ "@type": "CreativeWork", url: s.url, name: s.host })),
  };
}

export function profilePageJsonLd(author: PublicAuthor): Json {
  const url = absolute(paths.author(author.slug));
  return {
    "@type": "ProfilePage",
    "@id": url,
    url,
    name: `${author.name} su ${SITE_NAME}`,
    inLanguage: SITE_LANGUAGE,
    isPartOf: { "@id": SITE_ID() },
    mainEntity: personJsonLd(author),
  };
}

export function collectionPageJsonLd(name: string, path: string, description: string): Json {
  return {
    "@type": "CollectionPage",
    "@id": absolute(path),
    url: absolute(path),
    name,
    description,
    inLanguage: SITE_LANGUAGE,
    isPartOf: { "@id": SITE_ID() },
  };
}

// Un solo blocco JSON-LD per pagina, con @graph. Toglie i campi vuoti.
export function jsonLdGraph(nodes: Json[]) {
  return { "@context": "https://schema.org", "@graph": nodes.map(prune) };
}

function prune(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(prune);
  if (value && typeof value === "object") {
    const out: Json = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined || v === null || (Array.isArray(v) && v.length === 0)) continue;
      out[k] = prune(v);
    }
    return out;
  }
  return value;
}

// Testo sicuro per <script type="application/ld+json"> (niente "</script>").
export function serializeJsonLd(data: unknown) {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
