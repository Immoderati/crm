import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { HIDDEN_CATEGORY_SLUGS, type NewTag, type TermRef } from "./index";

// Tutte le categorie che esistono (sono poche, ~40), tranne quelle di servizio
// dell'archivio WordPress ("Uncategorized", "generated_texts", quella russa).
export async function loadCategories(db: SupabaseClient): Promise<TermRef[]> {
  const { data } = await db
    .from("terms")
    .select("id, name, slug")
    .eq("taxonomy", "category")
    .not("slug", "in", `(${HIDDEN_CATEGORY_SLUGS.join(",")})`)
    .order("name");
  return (data ?? []) as TermRef[];
}

// Tag più usati (per suggerire all'IA e per i suggerimenti dell'editor).
export async function loadTopTags(db: SupabaseClient, limit = 150): Promise<{ name: string; slug: string }[]> {
  const { data } = await db
    .from("terms")
    .select("name, slug")
    .eq("taxonomy", "post_tag")
    .order("count", { ascending: false })
    .limit(limit);
  return (data ?? []) as { name: string; slug: string }[];
}

// Tag tra tutti quelli esistenti con questi slug (per riconoscere i nomi veri).
export async function loadTagsBySlug(db: SupabaseClient, slugs: string[]): Promise<{ name: string; slug: string }[]> {
  if (!slugs.length) return [];
  const { data } = await db.from("terms").select("name, slug").eq("taxonomy", "post_tag").in("slug", slugs);
  return (data ?? []) as { name: string; slug: string }[];
}

export type PostTerms = { categoryIds: number[]; tags: string[] };

export async function loadPostTerms(db: SupabaseClient, postId: number): Promise<PostTerms> {
  const { data } = await db
    .from("post_terms")
    .select("term_order, terms(id, taxonomy, name)")
    .eq("post_id", postId)
    .order("term_order");
  const rows = (data ?? []) as unknown as {
    terms: { id: number; taxonomy: string; name: string } | { id: number; taxonomy: string; name: string }[] | null;
  }[];
  const terms = rows.flatMap((r) => (Array.isArray(r.terms) ? r.terms : r.terms ? [r.terms] : []));
  return {
    categoryIds: terms.filter((t) => t.taxonomy === "category").map((t) => t.id),
    tags: terms.filter((t) => t.taxonomy === "post_tag").map((t) => t.name),
  };
}

// Salva (sostituisce) categorie e tag di un articolo. Ritorna il messaggio
// d'errore in italiano, o null se è andata bene.
export async function savePostTerms(
  db: SupabaseClient,
  postId: number,
  categoryIds: number[],
  tags: NewTag[],
): Promise<string | null> {
  const { error } = await db.rpc("set_post_terms", {
    p_post_id: postId,
    p_category_ids: categoryIds,
    p_tags: tags,
  });
  if (!error) return null;
  return error.code === "P0001" ? error.message : "Impossibile salvare categorie e tag.";
}
