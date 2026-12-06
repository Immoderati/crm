import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { supabasePublishableKey, supabaseUrl } from "@/lib/supabase/env";
import { readingMinutes, summarize } from "./site";

// Dati del sito pubblico. Si leggono SEMPRE come lettore anonimo (nessun cookie,
// nessuna sessione): valgono le regole di sicurezza del database per "anon",
// che mostrano solo articoli pubblicati e nome/slug degli autori.
// I risultati sono in cache ("use cache") e si aggiornano da soli ogni minuto,
// oppure subito quando un revisore pubblica (updateTag("posts")).

export const PUBLIC_TAG = "posts";
export const PAGE_SIZE = 12;

function anonClient() {
  return createClient(supabaseUrl, supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export type PublicAuthor = { id: number; slug: string; name: string };
export type PublicTerm = { taxonomy: string; slug: string; name: string };
export type PublicCover = { url: string; alt: string };

export type PublicPostSummary = {
  id: number;
  slug: string;
  title: string;
  summary: string;
  publishedAt: string | null;
  modifiedAt: string | null;
  readingMinutes: number;
  author: PublicAuthor | null;
  categories: PublicTerm[];
  tags: PublicTerm[];
  cover: PublicCover | null;
};

export type PublicPost = PublicPostSummary & { excerpt: string; content: string };

// Colonne lette: mai password, guid o altri campi interni.
const POST_COLUMNS =
  "id, slug, title, excerpt, content, published_at, modified_at, author:authors(id, nicename, display_name), post_terms(terms(taxonomy, slug, name))";

type Row = {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  published_at: string | null;
  modified_at: string | null;
  author: { id: number; nicename: string | null; display_name: string | null } | null;
  post_terms: { terms: PublicTerm | null }[] | null;
};

function authorOf(a: Row["author"]): PublicAuthor | null {
  if (!a) return null;
  return {
    id: a.id,
    slug: a.nicename?.trim() || String(a.id),
    name: a.display_name?.trim() || "Redazione",
  };
}

function toPost(row: Row, covers: Map<number, PublicCover>): PublicPost {
  const terms = (row.post_terms ?? []).map((pt) => pt.terms).filter((t): t is PublicTerm => !!t);
  return {
    id: row.id,
    slug: row.slug || String(row.id),
    title: row.title || "(senza titolo)",
    excerpt: row.excerpt ?? "",
    content: row.content ?? "",
    summary: summarize(row.excerpt ?? "", row.content ?? ""),
    publishedAt: row.published_at,
    modifiedAt: row.modified_at,
    readingMinutes: readingMinutes(row.content ?? ""),
    author: authorOf(row.author),
    categories: terms.filter((t) => t.taxonomy === "category"),
    tags: terms.filter((t) => t.taxonomy === "post_tag"),
    cover: covers.get(row.id) ?? null,
  };
}

function toSummary(post: PublicPost): PublicPostSummary {
  // Le liste non portano il testo intero: pagine più leggere.
  const { content: _c, excerpt: _e, ...rest } = post;
  void _c;
  void _e;
  return rest;
}

// Copertine (immagine in evidenza di WordPress), se presenti.
// Ipotesi: gli allegati migrati hanno storage_path "bucket/percorso" in un
// bucket pubblico di Supabase Storage; altrimenti si usa l'URL originale (guid).
async function loadCovers(ids: number[]) {
  const map = new Map<number, PublicCover>();
  if (!ids.length) return map;
  const { data, error } = await anonClient().rpc("public_post_covers", { p_post_ids: ids });
  if (error || !data) return map; // es. migrazione non ancora applicata: niente copertine
  for (const c of data as { post_id: number; url: string | null; storage_path: string | null; alt: string }[]) {
    const url = c.storage_path
      ? `${supabaseUrl}/storage/v1/object/public/${c.storage_path.replace(/^\/+/, "")}`
      : c.url;
    if (url && /^https?:\/\//.test(url)) map.set(c.post_id, { url, alt: c.alt ?? "" });
  }
  return map;
}

function basePostsQuery(extraSelect = "") {
  return anonClient()
    .from("posts")
    .select(POST_COLUMNS + extraSelect, { count: "exact" })
    .eq("post_type", "post")
    .eq("status", "publish")
    .eq("password", "")
    .order("published_at", { ascending: false, nullsFirst: false })
    .order("id", { ascending: false });
}

async function finish(rows: Row[] | null, count: number | null) {
  const list = rows ?? [];
  const covers = await loadCovers(list.map((r) => r.id));
  return { posts: list.map((r) => toSummary(toPost(r, covers))), total: count ?? list.length };
}

export type PostPage = { posts: PublicPostSummary[]; total: number };

function rangeOf(page: number) {
  const p = Math.max(1, Math.floor(page) || 1);
  return [(p - 1) * PAGE_SIZE, p * PAGE_SIZE - 1] as const;
}

export async function getLatestPosts(page = 1): Promise<PostPage> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PUBLIC_TAG);
  const [from, to] = rangeOf(page);
  const { data, count, error } = await basePostsQuery().range(from, to);
  if (error) throw new Error(`Articoli non disponibili: ${error.message}`);
  return finish(data as unknown as Row[], count);
}

export async function getPostBySlug(slug: string): Promise<PublicPost | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PUBLIC_TAG);
  const { data, error } = await basePostsQuery().eq("slug", slug).limit(1);
  if (error) throw new Error(`Articolo non disponibile: ${error.message}`);
  const row = (data as unknown as Row[] | null)?.[0];
  if (!row) return null;
  const covers = await loadCovers([row.id]);
  return toPost(row, covers);
}

export async function getPostSlugById(id: number): Promise<string | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PUBLIC_TAG);
  const { data } = await anonClient()
    .from("posts")
    .select("slug")
    .eq("id", id)
    .eq("post_type", "post")
    .eq("status", "publish")
    .eq("password", "")
    .maybeSingle();
  return data?.slug || null;
}

// Esiste un articolo pubblicato con questo slug? (per i vecchi link di WordPress)
export async function getPublishedSlug(slug: string): Promise<string | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PUBLIC_TAG);
  const { data } = await anonClient()
    .from("posts")
    .select("slug")
    .eq("slug", slug)
    .eq("post_type", "post")
    .eq("status", "publish")
    .eq("password", "")
    .limit(1);
  return (data as { slug: string }[] | null)?.[0]?.slug || null;
}

export async function getTerm(taxonomy: "category" | "post_tag", slug: string) {
  "use cache";
  cacheLife("minutes");
  cacheTag(PUBLIC_TAG);
  const { data } = await anonClient()
    .from("terms")
    .select("id, name, slug, description")
    .eq("taxonomy", taxonomy)
    .eq("slug", slug)
    .maybeSingle();
  return data as { id: number; name: string; slug: string; description: string } | null;
}

export async function getPostsByTerm(termId: number, page = 1): Promise<PostPage> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PUBLIC_TAG);
  const [from, to] = rangeOf(page);
  const { data, count, error } = await basePostsQuery(", filtro:post_terms!inner(term_id)")
    .eq("filtro.term_id", termId)
    .range(from, to);
  if (error) throw new Error(`Articoli non disponibili: ${error.message}`);
  return finish(data as unknown as Row[], count);
}

export async function getAuthor(slug: string): Promise<PublicAuthor | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PUBLIC_TAG);
  const q = anonClient().from("authors").select("id, nicename, display_name");
  const { data } = /^\d+$/.test(slug)
    ? await q.eq("id", Number(slug)).maybeSingle()
    : await q.eq("nicename", slug).maybeSingle();
  return authorOf(data as Row["author"]);
}

export async function getPostsByAuthor(authorId: number, page = 1): Promise<PostPage> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PUBLIC_TAG);
  const [from, to] = rangeOf(page);
  const { data, count, error } = await basePostsQuery().eq("author_id", authorId).range(from, to);
  if (error) throw new Error(`Articoli non disponibili: ${error.message}`);
  return finish(data as unknown as Row[], count);
}

// Ricerca semplice su titolo, sommario e testo.
export async function searchPosts(query: string, page = 1): Promise<PostPage> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PUBLIC_TAG);
  // Tolti i caratteri che hanno un significato nei filtri del database.
  const q = query.replace(/[%_,()*\\"'.:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  if (q.length < 2) return { posts: [], total: 0 };
  const like = `"%${q}%"`;
  const [from, to] = rangeOf(page);
  const { data, count, error } = await basePostsQuery()
    .or(`title.ilike.${like},excerpt.ilike.${like},content.ilike.${like}`)
    .range(from, to);
  if (error) throw new Error(`Ricerca non disponibile: ${error.message}`);
  return finish(data as unknown as Row[], count);
}

// Articoli correlati: stessa categoria o tag, altrimenti i più recenti.
export async function getRelatedPosts(post: PublicPost, limit = 3): Promise<PublicPostSummary[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PUBLIC_TAG);
  const first = post.categories[0] ?? post.tags[0];
  let pool: PublicPostSummary[] = [];
  if (first) {
    const term = await getTerm(first.taxonomy as "category" | "post_tag", first.slug);
    if (term) pool = (await getPostsByTerm(term.id)).posts;
  }
  if (pool.filter((p) => p.id !== post.id).length < limit) {
    pool = [...pool, ...(await getLatestPosts()).posts];
  }
  const seen = new Set<number>([post.id]);
  return pool.filter((p) => !seen.has(p.id) && seen.add(p.id)).slice(0, limit);
}

// Supabase restituisce al massimo 1000 righe per richiesta: per sitemap e
// indici si leggono più pagine di fila.
const DB_PAGE = 1000;

async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>, max: number) {
  const out: T[] = [];
  for (let from = 0; from < max; from += DB_PAGE) {
    const { data, error } = await page(from, Math.min(from + DB_PAGE, max) - 1);
    if (error || !Array.isArray(data)) break;
    out.push(...(data as T[]));
    if (data.length < DB_PAGE) break;
  }
  return out;
}

export type IndexPost = {
  id: number;
  slug: string;
  title: string;
  published_at: string | null;
  modified_at: string | null;
};

// Per sitemap, sitemap di Google News e llms.txt. Il limite di una sitemap è
// 50.000 indirizzi: oltre servirà generateSitemaps (vedi docs/brain/seo.md).
export async function getAllPostsForIndex(max = 45000): Promise<IndexPost[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PUBLIC_TAG);
  return readAll<IndexPost>(
    (from, to) =>
      anonClient()
        .from("posts")
        .select("id, slug, title, published_at, modified_at")
        .eq("post_type", "post")
        .eq("status", "publish")
        .eq("password", "")
        .order("published_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false })
        .range(from, to),
    max,
  );
}

export async function getFeedPosts(limit = 30): Promise<PublicPost[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PUBLIC_TAG);
  const { data, error } = await basePostsQuery().range(0, limit - 1);
  if (error) return [];
  const covers = await loadCovers(((data ?? []) as unknown as Row[]).map((r) => r.id));
  return ((data ?? []) as unknown as Row[]).map((r) => toPost(r, covers));
}

// Categorie più usate, per il menu del sito.
export async function getTopCategories(limit = 8): Promise<PublicTerm[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PUBLIC_TAG);
  const { data } = await anonClient()
    .from("terms")
    .select("taxonomy, slug, name, count")
    .eq("taxonomy", "category")
    .gt("count", 0)
    .neq("slug", "uncategorized")
    .order("count", { ascending: false })
    .limit(limit);
  return ((data ?? []) as (PublicTerm & { count: number })[]).map(({ taxonomy, slug, name }) => ({
    taxonomy,
    slug,
    name,
  }));
}

export async function getIndexTerms() {
  "use cache";
  cacheLife("minutes");
  cacheTag(PUBLIC_TAG);
  return readAll<{ taxonomy: string; slug: string }>(
    (from, to) =>
      anonClient()
        .from("terms")
        .select("taxonomy, slug")
        .in("taxonomy", ["category", "post_tag"])
        .gt("count", 0)
        .order("id")
        .range(from, to),
    45000,
  );
}

export async function getIndexAuthors() {
  "use cache";
  cacheLife("minutes");
  cacheTag(PUBLIC_TAG);
  const rows = await readAll<NonNullable<Row["author"]>>(
    (from, to) => anonClient().from("authors").select("id, nicename, display_name").order("id").range(from, to),
    10000,
  );
  return rows.map(authorOf).filter((a): a is PublicAuthor => !!a);
}
