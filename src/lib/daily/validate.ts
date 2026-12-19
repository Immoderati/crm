import { newFacts, findPlaceholders, countWords } from "@/lib/ai/transform-text";
import { DAILY, NOMI_NOTI } from "./config";
import { hostOf } from "./select";

// Controlli dell'articolo scritto dall'IA fatti dal codice, non dall'IA.
// `errors` = da rifare; `warnings` = li legge il revisore.

const URL_RE = /https?:\/\/[^\s)\]>"']+/gi;

export function cleanUrl(u: string) {
  return u.replace(/[.,;:!?]+$/, "").replace(/\/+$/, "");
}

export function urlsIn(text: string) {
  return [...text.matchAll(URL_RE)].map((m) => cleanUrl(m[0]));
}

export type Validation = { errors: string[]; warnings: string[]; words: number; sourcesCited: string[] };

export function validateArticle(
  article: { title: string; excerpt: string; content: string },
  allowedUrls: string[],
  sourceMaterial: string,
): Validation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const all = `${article.title}\n${article.excerpt}\n${article.content}`;
  const words = countWords(article.content);
  if (!article.title.trim()) errors.push("Manca il titolo.");
  if (!article.excerpt.trim()) errors.push("Manca il sommario.");
  if (words < DAILY.minParole) errors.push(`Articolo troppo corto (${words} parole): servono almeno ${DAILY.minParole}.`);
  if (words > DAILY.maxParole) errors.push(`Articolo troppo lungo (${words} parole): al massimo ${DAILY.maxParole}.`);

  const allowed = new Set(allowedUrls.map(cleanUrl));
  const cited = new Set<string>();
  const invented: string[] = [];
  for (const u of urlsIn(all)) {
    if (allowed.has(u)) cited.add(u);
    else invented.push(u);
  }
  if (invented.length) {
    errors.push(`Indirizzi che non sono tra le fonti fornite (vietato inventarli): ${[...new Set(invented)].slice(0, 5).join(", ")}.`);
  }
  const outlets = new Set([...cited].map(hostOf));
  if (outlets.size < DAILY.minTestate) {
    errors.push(`L'articolo cita ${outlets.size} testata/e: ne servono almeno ${DAILY.minTestate}, con (fonte: Nome, indirizzo).`);
  }
  if (findPlaceholders(all).length || /\[[^\]]{2,}\]/.test(all)) {
    errors.push("Ci sono segni tra parentesi quadre: non vanno usati.");
  }
  if (!/^#{1,3}\s*La nostra opinione/im.test(article.content)) {
    errors.push('Manca la parte "## La nostra opinione".');
  }

  if (words > DAILY.avvisoParole && words <= DAILY.maxParole) {
    warnings.push(`Articolo lungo (${words} parole): l'obiettivo è 700-900.`);
  }

  // Numeri e nomi che non stanno nelle fonti: li guarda il revisore.
  // (Si tolgono i sottotitoli e le citazioni "(fonte: ...)": non sono fatti.)
  const facts = all.replace(/^#{1,4}\s.*$/gm, " ").replace(/\(fonte:[^)]*\)/gi, " ");
  // Si aggiungono ai testi delle fonti i nomi comuni (Usa, Kiev, Bruxelles...).
  for (const f of newFacts(`${sourceMaterial}\n${NOMI_NOTI.join(" ")}`, facts, 15)) {
    warnings.push(`${f.tipo === "numero" ? "Numero" : "Nome"} non trovato nelle fonti lette: ${f.testo}`);
  }
  return { errors, warnings, words, sourcesCited: [...cited] };
}
