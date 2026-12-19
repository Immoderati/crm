// Categorie e tag degli articoli: logica pura, senza database (si prova con
// i test unitari). Le tabelle sono `terms` e `post_terms` (compatibili con
// WordPress); la scrittura passa dalla funzione `set_post_terms`.
import { slugify } from "@/lib/posts";

export const MAX_CATEGORIES = 3;
export const MAX_TAGS = 8;
// Per l'IA: meglio poche e precise.
export const AI_MAX_CATEGORIES = 2;
export const AI_MAX_TAGS = 6;

// Categorie di servizio dell'archivio WordPress: non si propongono.
export const HIDDEN_CATEGORY_SLUGS = ["uncategorized", "bez-rubriki", "generated-texts"];

export type TermRef = { id: number; name: string; slug: string };
export type NewTag = { name: string; slug: string };

// "  #Parlamento   europeo " -> "Parlamento europeo". Null se non è un nome valido.
export function cleanTagName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.replace(/^[#\s]+/, "").replace(/[,;]+/g, " ").replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 60) return null;
  if (!slugify(name)) return null;
  return name;
}

// Senza doppioni (stesso slug), nell'ordine dato, al massimo `max`.
export function uniqueTags(names: unknown[], max = MAX_TAGS): NewTag[] {
  const seen = new Set<string>();
  const out: NewTag[] = [];
  for (const n of names) {
    const name = cleanTagName(n);
    if (!name) continue;
    const slug = slugify(name);
    if (seen.has(slug) || slug.length > 80) continue;
    seen.add(slug);
    out.push({ name, slug });
    if (out.length >= max) break;
  }
  return out;
}

// Dal modulo dell'editor: caselle "categoria" (id) e campi "tag" (nome).
export function parseTermsForm(formData: FormData) {
  const ids = formData
    .getAll("categoria")
    .map((v) => Number(v))
    .filter((n) => Number.isSafeInteger(n) && n > 0);
  return {
    categoryIds: [...new Set(ids)],
    tags: uniqueTags(formData.getAll("tag")),
  };
}


const norm = (s: string) => slugify(s);

// Scelte dell'IA (nomi scritti dal modello) -> categorie esistenti e tag.
// Le categorie nuove non esistono: nomi sconosciuti si scartano. I tag che
// esistono già mantengono il loro nome; gli altri sono nuovi.
export function resolveAiTerms(
  raw: { categorie?: unknown; tag?: unknown },
  categories: TermRef[],
  knownTags: { name: string; slug: string }[],
): { categoryIds: number[]; tags: NewTag[] } {
  const catBySlug = new Map(categories.map((c) => [c.slug, c]));
  const catByName = new Map(categories.map((c) => [norm(c.name), c]));
  const categoryIds: number[] = [];
  for (const c of Array.isArray(raw.categorie) ? raw.categorie : []) {
    if (typeof c !== "string") continue;
    const hit = catBySlug.get(c.trim()) ?? catByName.get(norm(c));
    if (hit && !categoryIds.includes(hit.id)) categoryIds.push(hit.id);
    if (categoryIds.length >= AI_MAX_CATEGORIES) break;
  }
  const known = new Map(knownTags.map((t) => [t.slug, t.name]));
  const tags = uniqueTags(Array.isArray(raw.tag) ? raw.tag : [], AI_MAX_TAGS).map((t) => ({
    slug: t.slug,
    name: known.get(t.slug) ?? t.name,
  }));
  return { categoryIds, tags };
}

// Testo per il prompt: elenco delle categorie e dei tag più usati.
export function termsPrompt(categories: TermRef[], topTags: { name: string }[]) {
  return [
    "CATEGORIE (scegline 1 o 2, SOLO da questo elenco, scritte esattamente così)",
    categories.map((c) => `- ${c.name}`).join("\n"),
    "",
    "TAG GIÀ USATI (scegli da qui quando calzano; se non ce n'è uno adatto puoi proporne di nuovi, brevi e specifici: un luogo, una persona, un tema)",
    topTags.map((t) => t.name).join(", "),
    "",
    `Dai da 3 a ${AI_MAX_TAGS} tag in tutto, senza # e senza ripetere la categoria.`,
  ].join("\n");
}
