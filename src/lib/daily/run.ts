import "server-only";

import { guidelinesPrompt, loadActiveGuidelines } from "@/lib/ai/guidelines";
import { MistralError, mistralConfigured, mistralJson, mistralTransformModel, type AiUsage } from "@/lib/ai/mistral";
import { startUsage } from "@/lib/ai/usage";
import type { Guidelines } from "@/lib/ai/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { findListed, hostMatches, type SourceDomain } from "@/lib/sources/domains";
import { loadSourceList } from "@/lib/sources/server";
import { DAILY, FEEDS, REGOLE_SCELTA, REGOLE_SCRITTURA, TRENDS_URL, type FeedConfig } from "./config";
import { articleParagraphs, parseFeed, parseTrends, type RawItem, type Trend } from "./feeds";
import { checkPick, collectItems, hostAllowed, hostOf, type Item } from "./select";
import { validateArticle } from "./validate";
import { LINEA_EDITORIALE_BASE } from "./linea-base";
import { cleanArticleText, stripTrackingInText } from "./links";
import { NAMES_SCHEMA, REGOLE_NOMI, filterNameWarnings, nameWarnings } from "./names";
import { PROOFREAD_SCHEMA, REGOLE_RILETTURA, applyFixes, parseFixes } from "./proofread";
import { AI_MAX_CATEGORIES, AI_MAX_TAGS, resolveAiTerms, termsPrompt, uniqueTags, type TermRef } from "@/lib/terms";
import { loadCategories, loadTagsBySlug, loadTopTags, savePostTerms } from "@/lib/terms/server";

// ============================================================================
// ARTICOLO DEL GIORNO
// Ogni mattina (cron di Vercel → /api/cron/articolo-del-giorno):
//   1. legge i feed delle testate e i trend di Google Italia;
//   2. l'IA sceglie il tema del giorno;
//   3. l'IA scrive l'articolo usando SOLO le notizie di quel tema;
//   4. il codice controlla (fonti vere, lunghezza, numeri nuovi);
//   5. l'articolo va in revisione come bozza di "Redazione IA": lo pubblica
//      solo un revisore umano.
// Non lancia mai errori: restituisce sempre un esito leggibile.
// ============================================================================

export type DailyResult = {
  status: "ok" | "skipped" | "failed";
  message: string;
  postId?: number;
};

const AUTHOR_LOGIN = "redazione-ia";

// Giorno in Italia (AAAA-MM-GG): è il giorno dell'articolo.
export function romeDay(now: Date) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(now);
}

async function getText(url: string, timeoutMs: number): Promise<{ text: string; finalUrl: string } | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "User-Agent": "ImmoderatiBot/1.0 (+https://immoderati.it)", Accept: "text/html,application/xhtml+xml,application/xml,text/xml,*/*" },
    });
    if (!res.ok) return null;
    return { text: (await res.text()).slice(0, 2_000_000), finalUrl: res.url || url };
  } catch {
    return null;
  }
}

async function readFeeds(): Promise<{ fetched: { feed: FeedConfig; items: RawItem[] }[]; failed: string[] }> {
  const results = await Promise.all(
    FEEDS.map(async (feed) => {
      const r = await getText(feed.url, DAILY.timeoutFeedMs);
      return { feed, items: r ? parseFeed(r.text) : null };
    }),
  );
  return {
    fetched: results.filter((r) => r.items).map((r) => ({ feed: r.feed, items: r.items as RawItem[] })),
    failed: results.filter((r) => !r.items).map((r) => r.feed.url),
  };
}

async function readTrends(): Promise<Trend[]> {
  const r = await getText(TRENDS_URL, DAILY.timeoutFeedMs);
  return r ? parseTrends(r.text) : [];
}

const PICK_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["tema", "motivo", "angolo", "notizie", "trend_usati"],
  properties: {
    tema: { type: "string", description: "Il tema del giorno in una frase breve." },
    motivo: { type: "string", description: "Perché proprio questo, in una o due frasi (importanza e legame con la linea editoriale)." },
    angolo: { type: "string", description: "L'angolo dell'articolo: cosa vogliamo far capire al lettore." },
    notizie: { type: "array", items: { type: "integer" }, description: "I numeri delle notizie che raccontano il tema (da 2 a 8)." },
    trend_usati: { type: "array", items: { type: "string" }, description: "I trend di Google che confermano l'interesse, se ce ne sono." },
  },
} as const;

const WRITE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["titolo", "sommario", "testo", "categorie", "tag"],
  properties: {
    titolo: { type: "string", description: "Titolo chiaro e diretto (massimo 100 caratteri)." },
    sommario: { type: "string", description: "Una o due frasi che dicono cosa succede e perché conta." },
    testo: { type: "string", description: "L'articolo in Markdown semplice, con la parte finale \"## La nostra opinione\"." },
    categorie: {
      type: "array",
      items: { type: "string" },
      description: `1 o 2 categorie, scritte esattamente come nell'elenco fornito (massimo ${AI_MAX_CATEGORIES}).`,
    },
    tag: { type: "array", items: { type: "string" }, description: `Da 3 a ${AI_MAX_TAGS} tag brevi e specifici, senza #.` },
  },
} as const;

// Se nella pagina "Linea editoriale" non c'è niente, vale il testo di riserva.
const RISERVA: Guidelines = { id: 0, content: LINEA_EDITORIALE_BASE, created_at: "" };

function systemBase(g: Guidelines | null) {
  return [
    "Sei la Redazione IA di Immoderati, una testata giornalistica italiana. Segui la linea editoriale qui sotto: è l'unica che vale.",
    "",
    guidelinesPrompt(g ?? RISERVA),
  ].join("\n");
}

function newsLine(i: Item) {
  const date = i.publishedAt ? new Date(i.publishedAt).toISOString().slice(0, 16).replace("T", " ") : "";
  return `[${i.id}] ${i.source}${i.paywalled ? " (a pagamento)" : ""} | ${date} | ${i.title}${i.summary ? ` — ${i.summary.slice(0, 200)}` : ""}`;
}

type Picked = { tema: string; motivo: string; angolo: string; picked: Item[]; trends: string[] };

async function pickTopic(
  items: Item[],
  trends: Trend[],
  recent: string[],
  g: Guidelines | null,
  meter: (u: AiUsage) => void,
): Promise<Picked | { error: string }> {
  const user = [
    `Oggi è ${romeDay(new Date())}. Scegli il tema del giorno.`,
    "",
    "REGOLE",
    ...REGOLE_SCELTA.map((r) => `- ${r}`),
    "",
    "TEMI GIÀ TRATTATI NEGLI ULTIMI GIORNI",
    recent.length ? recent.map((r) => `- ${r}`).join("\n") : "(nessuno)",
    "",
    "TREND DI GOOGLE IN ITALIA (solo indizio di interesse)",
    trends.length ? trends.map((t) => `- ${t.title}${t.traffic ? ` (${t.traffic})` : ""}`).join("\n") : "(non disponibili)",
    "",
    "NOTIZIE (numero | testata | data | titolo — sommario)",
    items.map(newsLine).join("\n"),
  ].join("\n");
  try {
    const raw = (await mistralJson(
      [
        { role: "system", content: systemBase(g) },
        { role: "user", content: user },
      ],
      "tema_del_giorno",
      PICK_SCHEMA as unknown as Record<string, unknown>,
      { onUsage: meter, reasoning: DAILY.ragionamento, model: mistralTransformModel(), temperature: 0.2, maxTokens: 10_000, timeoutMs: DAILY.timeoutSceltaMs },
    )) as Record<string, unknown>;
    const check = checkPick(items, raw.notizie);
    if (!check.ok) return { error: check.error };
    const s = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
    return {
      tema: s(raw.tema, 200),
      motivo: s(raw.motivo, 600),
      angolo: s(raw.angolo, 600),
      picked: check.picked,
      trends: (Array.isArray(raw.trend_usati) ? raw.trend_usati : []).map((t) => s(t, 120)).filter(Boolean).slice(0, 5),
    };
  } catch (e) {
    return { error: errText(e) };
  }
}

const errText = (e: unknown) =>
  (e instanceof MistralError ? `${e.message} ${e.detail}` : String(e)).slice(0, 500);

// Per ogni notizia scelta: testo letto dalla pagina (solo testate aperte).
async function sourcePack(picked: Item[]) {
  return Promise.all(
    picked.map(async (it) => {
      let body = "";
      if (!it.paywalled) {
        const feed = FEEDS.find((f) => f.name === it.source);
        const r = await getText(it.link, DAILY.timeoutArticoloMs);
        // Anche dopo i redirect si resta sul dominio della testata.
        if (r && feed && hostAllowed(hostOf(r.finalUrl), feed.hosts)) {
          body = articleParagraphs(r.text, DAILY.maxCaratteriPerFonte);
        }
      }
      return { item: it, body };
    }),
  );
}

function packText(pack: { item: Item; body: string }[]) {
  return pack
    .map(({ item, body }) =>
      [
        `### Fonte ${item.id}: ${item.source}${item.paywalled ? " (solo titolo e sommario)" : ""}`,
        `Indirizzo: ${item.link}`,
        `Titolo: ${item.title}`,
        item.summary ? `Sommario: ${item.summary}` : "",
        body ? `Testo letto:\n${body}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n");
}

type Written = { title: string; excerpt: string; content: string; categorie: unknown; tag: unknown };
type Vocabulary = { categories: TermRef[]; topTags: { name: string; slug: string }[] };

async function writeArticle(
  topic: Picked,
  pack: { item: Item; body: string }[],
  g: Guidelines | null,
  meter: (u: AiUsage) => void,
  feedback: string[],
  timeoutMs: number,
  vocab: Vocabulary,
): Promise<Written | { error: string }> {
  const user = [
    `Scrivi l'articolo del giorno sul tema: ${topic.tema}`,
    `Angolo: ${topic.angolo}`,
    "",
    "REGOLE",
    ...REGOLE_SCRITTURA.map((r) => `- ${r}`),
    ...(feedback.length ? ["", "LA VERSIONE PRECEDENTE È STATA RIFIUTATA. Correggi questi problemi:", ...feedback.map((f) => `- ${f}`)] : []),
    "",
    ...(vocab.categories.length ? [termsPrompt(vocab.categories, vocab.topTags), ""] : []),
    "FONTI (le uniche che puoi usare e citare)",
    packText(pack),
  ].join("\n");
  try {
    const raw = (await mistralJson(
      [
        { role: "system", content: systemBase(g) },
        { role: "user", content: user },
      ],
      "articolo_del_giorno",
      WRITE_SCHEMA as unknown as Record<string, unknown>,
      { onUsage: meter, reasoning: DAILY.ragionamento, model: mistralTransformModel(), temperature: 0.4, maxTokens: 12_000, timeoutMs },
    )) as Record<string, unknown>;
    const s = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
    return { title: s(raw.titolo, 300), excerpt: s(raw.sommario, 1000), content: s(raw.testo, 30_000), categorie: raw.categorie, tag: raw.tag };
  } catch (e) {
    return { error: errText(e) };
  }
}

// Rilettura di lingua e refusi: l'IA propone correzioni puntuali, il codice
// applica solo quelle sicure. Un errore o poco tempo: si salta, l'articolo
// resta com'è (il revisore legge comunque).
async function proofread(
  article: { title: string; excerpt: string; content: string },
  g: Guidelines | null,
  meter: (u: AiUsage) => void,
  timeoutMs: number,
) {
  try {
    const raw = await mistralJson(
      [
        { role: "system", content: systemBase(g) },
        {
          role: "user",
          content: [
            "Rileggi questo articolo prima della revisione e proponi correzioni di lingua e refusi.",
            "",
            "REGOLE",
            ...REGOLE_RILETTURA.map((r) => `- ${r}`),
            "",
            `TITOLO: ${article.title}`,
            `SOMMARIO: ${article.excerpt}`,
            "TESTO:",
            article.content,
          ].join("\n"),
        },
      ],
      "rilettura_articolo",
      PROOFREAD_SCHEMA as unknown as Record<string, unknown>,
      { onUsage: meter, reasoning: DAILY.ragionamento, temperature: 0.1, maxTokens: 3_000, timeoutMs },
    );
    return applyFixes(article, parseFixes(raw));
  } catch (e) {
    console.error("[articolo-del-giorno] rilettura saltata", errText(e));
    return null;
  }
}

// L'IA decide quali nomi propri "non trovati nelle fonti" vanno davvero
// controllati. Se non risponde, si lasciano tutti gli avvisi.
async function filterNames(
  warnings: string[],
  article: { title: string; excerpt: string; content: string },
  sourceText: string,
  g: Guidelines | null,
  meter: (u: AiUsage) => void,
  timeoutMs: number,
) {
  const names = nameWarnings(warnings);
  if (!names.length) return warnings;
  try {
    const raw = await mistralJson(
      [
        { role: "system", content: systemBase(g) },
        {
          role: "user",
          content: [
            "REGOLE",
            ...REGOLE_NOMI.map((r) => `- ${r}`),
            "",
            "NOMI DA VALUTARE",
            ...names.map((n) => `- ${n}`),
            "",
            "ARTICOLO",
            `${article.title}\n${article.excerpt}\n${article.content}`,
            "",
            "FONTI LETTE",
            sourceText.slice(0, 30_000),
          ].join("\n"),
        },
      ],
      "filtro_nomi",
      NAMES_SCHEMA as unknown as Record<string, unknown>,
      { onUsage: meter, reasoning: DAILY.ragionamento, temperature: 0.1, maxTokens: 2_000, timeoutMs },
    );
    return filterNameWarnings(warnings, raw);
  } catch (e) {
    console.error("[articolo-del-giorno] filtro nomi saltato", errText(e));
    return warnings;
  }
}

export async function runDailyArticle(now = new Date()): Promise<DailyResult> {
  const startedAt = Date.now();
  const admin = createAdminClient();
  if (!admin) return { status: "skipped", message: "Manca SUPABASE_SECRET_KEY: l'articolo del giorno non può partire." };
  if (!mistralConfigured()) return { status: "skipped", message: "Manca MISTRAL_API_KEY: l'IA è spenta." };

  const day = romeDay(now);
  const { data: done } = await admin.from("daily_articles").select("id, post_id").eq("day", day).eq("status", "ok").maybeSingle();
  if (done) return { status: "skipped", message: `L'articolo di oggi (${day}) c'è già.`, postId: done.post_id ?? undefined };

  const fail = async (note: string, extra: Record<string, unknown> = {}): Promise<DailyResult> => {
    console.error("[articolo-del-giorno]", note);
    await admin.from("daily_articles").insert({ day, status: "failed", note: note.slice(0, 1000), ...extra });
    return { status: "failed", message: note };
  };

  const gate = await startUsage(null, "articolo_giornaliero", null);
  if (!gate.ok) return { status: "skipped", message: gate.message };
  const { ticket } = gate;
  let ok = false;
  try {
    const sourceList: SourceDomain[] = await loadSourceList(admin);
    const blocked = (host: string) => sourceList.some((d) => d.level === "blocca" && hostMatches(host, d.domain));
    const [feeds, trends] = await Promise.all([readFeeds(), readTrends()]);
    const items = collectItems(feeds.fetched, now.getTime(), blocked);
    if (items.length < 8) {
      return await fail(`Troppe poche notizie lette (${items.length}; feed non raggiunti: ${feeds.failed.length}).`);
    }

    const since = new Date(now.getTime() - DAILY.giorniSenzaRipetere * 86_400_000).toISOString().slice(0, 10);
    const { data: past } = await admin.from("daily_articles").select("topic").eq("status", "ok").gte("day", since);
    const recent = (past ?? []).map((p) => p.topic).filter(Boolean);
    const guidelines = await loadActiveGuidelines(admin as unknown as Parameters<typeof loadActiveGuidelines>[0]);

    // Due tentativi: una risposta incompleta o una scelta non valida capita.
    let topic = await pickTopic(items, trends, recent, guidelines, ticket.meter);
    if ("error" in topic) topic = await pickTopic(items, trends, recent, guidelines, ticket.meter);
    if ("error" in topic) return await fail(`Scelta del tema non riuscita: ${topic.error}`);

    const pack = await sourcePack(topic.picked);
    const material = packText(pack);
    const allowed = topic.picked.map((i) => i.link);

    // Categorie e tag esistenti, da preferire (se non si leggono, l'articolo parte lo stesso).
    const vocab: Vocabulary = { categories: [], topTags: [] };
    try {
      const db = admin as unknown as Parameters<typeof loadCategories>[0];
      [vocab.categories, vocab.topTags] = await Promise.all([loadCategories(db), loadTopTags(db)]);
    } catch (e) {
      console.error("[articolo-del-giorno] categorie e tag non letti", errText(e));
    }

    let written: Written | null = null;
    let feedback: string[] = [];
    let result: ReturnType<typeof validateArticle> | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      // Tempo rimasto sui 300 secondi della route: se non basta, non si riprova.
      const left = DAILY.budgetTotaleMs - (Date.now() - startedAt) - DAILY.margineMs;
      if (left < 60_000) break;
      const w = await writeArticle(topic, pack, guidelines, ticket.meter, feedback, Math.min(DAILY.timeoutScritturaMs, left), vocab);
      if ("error" in w) {
        feedback = [w.error];
        continue;
      }
      // Link senza parametri di tracciamento e citazioni una volta per paragrafo.
      w.content = cleanArticleText(w.content);
      w.excerpt = stripTrackingInText(w.excerpt);
      const v = validateArticle(w, allowed, material);
      written = w;
      result = v;
      if (!v.errors.length) break;
      feedback = v.errors;
    }
    if (!written || !result || result.errors.length) {
      return await fail(`Articolo non valido (tentativi: finiti o senza tempo): ${(result?.errors ?? feedback).join(" ")}`, { topic: topic.tema, reason: topic.motivo });
    }

    // Rilettura di lingua e refusi (modello del primo filtro, MISTRAL_MODEL).
    const leftProof = DAILY.budgetTotaleMs - (Date.now() - startedAt) - DAILY.margineMs;
    if (leftProof >= 30_000) {
      const p = await proofread(written, guidelines, ticket.meter, Math.min(DAILY.timeoutRiletturaMs, leftProof));
      if (p?.applied.length) {
        written = { ...written, ...p.article };
        result = validateArticle(written, allowed, material);
        if (result.errors.length) {
          return await fail(`Dopo la rilettura l'articolo non è più valido: ${result.errors.join(" ")}`, { topic: topic.tema, reason: topic.motivo });
        }
      }
    }

    // Nomi propri: l'IA toglie gli avvisi inutili (Usa, Kiev, Bruxelles...).
    const leftNames = DAILY.budgetTotaleMs - (Date.now() - startedAt) - DAILY.margineMs;
    if (leftNames >= 15_000) {
      result.warnings = await filterNames(result.warnings, written, material, guidelines, ticket.meter, Math.min(DAILY.timeoutNomiMs, leftNames));
    }

    // Se la fonte è bloccata dall'elenco fonti, l'articolo non parte.
    const hits = findListed({ excerpt: written.excerpt, content: written.content }, sourceList).filter((h) => h.level === "blocca");
    if (hits.length) return await fail(`L'articolo cita fonti bloccate: ${hits.map((h) => h.domain).join(", ")}.`);

    const { data: author } = await admin.from("authors").select("id").eq("login", AUTHOR_LOGIN).maybeSingle();
    if (!author) return await fail("Manca l'autore \"Redazione IA\" (migrazione non applicata).");

    const { data: post, error: postError } = await admin
      .from("posts")
      .insert({
        post_type: "post",
        status: "pending",
        title: written.title,
        excerpt: written.excerpt,
        content: written.content,
        author_id: author.id,
        modified_at: now.toISOString(),
      })
      .select("id")
      .single();
    if (postError || !post) return await fail(`Salvataggio dell'articolo non riuscito: ${postError?.message ?? "nessuna risposta"}`);

    await admin.from("post_meta").insert({ post_id: post.id, meta_key: "_ai_generated", meta_value: "daily" });
    // Categorie e tag: un errore qui non butta l'articolo (il revisore li sceglie).
    try {
      const db = admin as unknown as Parameters<typeof loadCategories>[0];
      const proposed = uniqueTags(Array.isArray(written.tag) ? written.tag : [], AI_MAX_TAGS);
      const known = [...vocab.topTags, ...(await loadTagsBySlug(db, proposed.map((t) => t.slug)))];
      const t = resolveAiTerms(written, vocab.categories, known);
      const err = await savePostTerms(db, post.id, t.categoryIds, t.tags);
      if (err) result.warnings.push(`Categorie e tag non assegnati: ${err}`);
    } catch (e) {
      console.error("[articolo-del-giorno] categorie e tag", errText(e));
      result.warnings.push("Categorie e tag non assegnati: scegli tu.");
    }
    const sources = pack.map(({ item, body }) => ({
      source: item.source,
      title: item.title,
      url: item.link,
      read: body ? "testo" : "solo titolo e sommario",
      cited: result.sourcesCited.includes(item.link.replace(/\/+$/, "")),
    }));
    const { error: logError } = await admin.from("daily_articles").insert({
      day,
      status: "ok",
      post_id: post.id,
      topic: topic.tema,
      reason: `${topic.motivo} Angolo: ${topic.angolo}`.slice(0, 1200),
      trends: topic.trends,
      sources,
      warnings: result.warnings,
    });
    if (logError) console.error("[articolo-del-giorno] registro", logError.message);
    ok = true;
    return { status: "ok", message: `Articolo in revisione: ${written.title}`, postId: post.id };
  } catch (e) {
    return await fail(`Errore imprevisto: ${errText(e)}`);
  } finally {
    await ticket.finish(ok);
  }
}
