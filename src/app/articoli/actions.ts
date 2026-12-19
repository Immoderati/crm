"use server";

import { redirect } from "next/navigation";
import { updateTag } from "next/cache";
import { PUBLIC_TAG } from "@/lib/public/data";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { slugify } from "@/lib/posts";
import {
  applySuggestions,
  cleanSourceLabel,
  cleanSourceUrl,
  contentHash,
  evaluate,
  insertSourceLinks,
  limitedCheck,
  precheck,
  runCheck,
  type AddedSource,
  type PostText,
} from "@/lib/ai/check";
import { loadActiveGuidelines } from "@/lib/ai/guidelines";
import { mistralConfigured } from "@/lib/ai/mistral";
import { reviewPrecheck, runAssistedReview } from "@/lib/ai/review";
import { startUsage } from "@/lib/ai/usage";
import {
  TRANSFORM_LENGTHS,
  runTransform,
  transformPrecheck,
  type TransformLength,
  type TransformOptions,
  type TransformStatus,
} from "@/lib/ai/transform";
import { hasPlaceholders } from "@/lib/ai/transform-text";
import { STANDARD } from "@/lib/ai/standards";
import {
  AI_CHECK_COLUMNS,
  type AiCheck,
  type AiReview,
  type AiSourceGap,
  type AiSourceLink,
} from "@/lib/ai/types";
import { canReview, getCurrentUser, isAdmin } from "@/lib/auth";
import { MAX_CATEGORIES, parseTermsForm } from "@/lib/terms";
import { savePostTerms } from "@/lib/terms/server";
import {
  blockedText,
  latestLinkCheck,
  listedSources,
  runLinkCheck,
  tooSoon,
} from "@/lib/sources/server";

const text = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");
const postId = (formData: FormData) => {
  const id = Number(formData.get("id"));
  if (!Number.isSafeInteger(id) || id <= 0) redirect("/articoli");
  return id;
};

// I messaggi scritti dal database (codice P0001) sono già in italiano semplice.
function dbMessage(error: { code?: string; message: string }, fallback: string) {
  return error.code === "P0001" ? error.message : fallback;
}

function go(path: string, params: Record<string, string>): never {
  redirect(`${path}?${new URLSearchParams(params).toString()}`);
}

function fields(formData: FormData) {
  const title = text(formData.get("title"));
  return {
    title,
    excerpt: text(formData.get("excerpt")),
    content: text(formData.get("content")),
    slug: slugify(title),
  };
}

// Categorie e tag dal modulo (se il modulo ha il selettore). Ritorna il
// messaggio d'errore o null. Va chiamata DOPO aver salvato l'articolo con la
// sessione dell'utente; i permessi li controlla il database (set_post_terms).
async function saveTerms(supabase: Db, id: number, formData: FormData) {
  if (formData.get("terms_present") !== "1") return null;
  const t = parseTermsForm(formData);
  if (t.categoryIds.length > MAX_CATEGORIES) return `Scegli al massimo ${MAX_CATEGORIES} categorie.`;
  return savePostTerms(supabase, id, t.categoryIds, t.tags);
}

export async function createDraft(formData: FormData) {
  const f = fields(formData);
  if (!f.title && !f.content) {
    go("/articoli/nuovo", { error: "Scrivi almeno un titolo o un testo." });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_draft", {
    p_title: f.title,
    p_excerpt: f.excerpt,
    p_content: f.content,
    p_slug: f.slug,
  });
  if (error || data == null) {
    go("/articoli/nuovo", {
      error: error ? dbMessage(error, "Impossibile salvare la bozza.") : "Impossibile salvare la bozza.",
    });
  }

  const termsError = await saveTerms(supabase, Number(data), formData);
  if (termsError) go(`/articoli/${data}`, { error: `Bozza salvata, ma ${termsError.charAt(0).toLowerCase()}${termsError.slice(1)}` });
  go(`/articoli/${data}`, { message: "Bozza salvata." });
}

async function saveDraft(id: number, formData: FormData) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("posts")
    .update(fields(formData))
    .eq("id", id)
    .eq("status", "draft")
    .select("id");
  if (error) return dbMessage(error, "Impossibile salvare la bozza.");
  if (!data?.length) return "Non puoi più modificare questo articolo.";
  const termsError = await saveTerms(supabase, id, formData);
  if (termsError) return `Testo salvato, ma ${termsError.charAt(0).toLowerCase()}${termsError.slice(1)}`;
  return null;
}

export async function updateDraft(formData: FormData) {
  const id = postId(formData);
  const err = await saveDraft(id, formData);
  if (err) go(`/articoli/${id}`, { error: err });
  go(`/articoli/${id}`, { message: "Bozza salvata." });
}

// ---------------------------------------------------------------------------
// Primo filtro IA
// ---------------------------------------------------------------------------

type Db = Awaited<ReturnType<typeof createClient>>;
type Writer = NonNullable<ReturnType<typeof createAdminClient>>;

const NO_WRITER_MESSAGE =
  "Il controllo automatico non è configurato su questo sito (manca la chiave segreta del database). Avvisa l'amministratore.";

// I controlli (post_ai_checks) li scrive solo il server, con la chiave
// segreta: gli utenti possono solo leggerli, così nessuno può scriversi un
// verdetto falso con chiamate dirette alle API. Va usato SOLO dopo che
// saveDraft è riuscito con la sessione dell'utente: è la prova che
// l'articolo è una bozza che l'utente può modificare.
function checksWriter(id: number): Writer {
  const admin = createAdminClient();
  if (!admin) {
    console.error("[primo-filtro] SUPABASE_SECRET_KEY mancante: impossibile salvare i controlli");
    go(`/articoli/${id}`, { error: NO_WRITER_MESSAGE });
  }
  return admin;
}

async function loadPost(supabase: Db, id: number) {
  const { data } = await supabase
    .from("posts")
    .select("title, excerpt, content")
    .eq("id", id)
    .maybeSingle();
  return data as PostText | null;
}

async function loadChecks(supabase: Db, id: number) {
  const { data } = await supabase
    .from("post_ai_checks")
    .select(AI_CHECK_COLUMNS)
    .eq("post_id", id)
    .order("id", { ascending: false })
    .limit(20);
  return (data ?? []) as AiCheck[];
}

// Legge dal modulo le scelte "Accetta"/"Rifiuta" sui suggerimenti e le salva.
async function saveDecisions(writer: Writer, formData: FormData, checks: AiCheck[]) {
  const checkId = Number(formData.get("ai_check_id"));
  const check = checks.find((c) => c.id === checkId);
  if (!check) return null;
  const decisions = { ...check.decisions };
  let changed = false;
  for (const s of check.suggestions) {
    const v = formData.get(`ai_${check.id}_${s.id}`);
    if ((v === "accepted" || v === "rejected") && decisions[s.id] !== v && decisions[s.id] !== "applied") {
      decisions[s.id] = v;
      changed = true;
    }
  }
  const { verdict, reasons } = evaluate(check, decisions);
  if (changed || verdict !== check.verdict) {
    await writer
      .from("post_ai_checks")
      .update({ decisions, verdict, blocking_reasons: reasons })
      .eq("id", check.id)
      .eq("post_id", check.post_id);
  }
  return { ...check, decisions, verdict, blocking_reasons: reasons };
}

function rejectedPairs(checks: AiCheck[]) {
  return checks.flatMap((c) =>
    c.suggestions
      .filter((s) => c.decisions[s.id] === "rejected")
      .map((s) => ({ originale: s.originale, proposta: s.proposta })),
  );
}

// Le fonti che l'autore ha già incollato: il nuovo controllo non le richiede più.
function addedSources(checks: AiCheck[]): AddedSource[] {
  return checks.flatMap((c) =>
    (c.source_gaps ?? [])
      .filter((g) => c.decisions[g.id] === "source_added")
      .map((g) => ({ frase: g.frase, url: c.source_links?.[g.id]?.url ?? "(link nel testo)" })),
  );
}

async function newCheck(supabase: Db, writer: Writer, id: number, post: PostText, checks: AiCheck[]) {
  const guidelines = await loadActiveGuidelines(supabase);
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub ?? null;
  // Prima di chiamare l'IA si controllano i limiti di consumo: se sono
  // raggiunti il controllo vale come "IA non disponibile", con il motivo.
  let result = precheck(post, guidelines);
  if (!result) {
    const gate = userId
      ? await startUsage(userId, "controllo", id)
      : ({ ok: false, message: "La sessione è scaduta: accedi di nuovo." } as const);
    if (!gate.ok) {
      result = limitedCheck(gate.message, guidelines);
    } else {
      result = await runCheck(post, rejectedPairs(checks), addedSources(checks), guidelines, gate.ticket.meter);
      await gate.ticket.finish(result.verdict !== "error", result.verdict === "error" ? result.error : "");
    }
  }
  const { data, error } = await writer
    .from("post_ai_checks")
    .insert({ post_id: id, created_by: userId, ...result })
    .select(AI_CHECK_COLUMNS)
    .single();
  if (error) {
    console.error("[primo-filtro] salvataggio", error.message);
    return null;
  }
  return data as AiCheck;
}

const PLACEHOLDERS_MESSAGE =
  "Nel testo ci sono ancora punti da completare, come \"[da verificare: ...]\": sostituiscili con il dato o la fonte, oppure togli la frase.";

const BLOCKED_PREFIX = "L'articolo cita una fonte bloccata dalla redazione: ";
const BLOCKED_SUFFIX = "Togli il link e usa un'altra fonte, poi manda di nuovo.";

async function currentUserId(supabase: Db) {
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ?? null;
}

async function linkCheckIfChanged(supabase: Db, writer: Writer, id: number, post: PostText) {
  const last = await latestLinkCheck(supabase, id);
  if (last && last.content_hash === contentHash(post)) return last;
  return runLinkCheck(writer, id, post, await currentUserId(supabase));
}

const FAIL_MESSAGE =
  "Il primo filtro ha trovato cose da sistemare prima della revisione: le trovi nel riquadro \"Primo filtro\".";
const ERROR_MESSAGE =
  "Il controllo automatico non ha risposto. Riprova tra un minuto. Se non funziona ancora, usa \"Manda senza controllo\".";

// Prepara il controllo sul testo attuale: salva la bozza e le scelte, e se
// serve chiede un nuovo controllo all'IA.
async function prepareCheck(formData: FormData, { forceNew, stopIfBlocked }: { forceNew: boolean; stopIfBlocked: boolean }) {
  const id = postId(formData);
  const err = await saveDraft(id, formData);
  if (err) go(`/articoli/${id}`, { error: err });
  const writer = checksWriter(id);

  const supabase = await createClient();
  const post = await loadPost(supabase, id);
  if (!post) go("/articoli", { error: "Articolo non trovato." });

  // Fonti bloccate dalla redazione: l'articolo non parte (lo rifiuta anche il
  // database), quindi non serve spendere un controllo IA.
  if (stopIfBlocked) {
    if (hasPlaceholders(`${post.title}\n${post.excerpt}\n${post.content}`)) {
      go(`/articoli/${id}`, { error: PLACEHOLDERS_MESSAGE });
    }
    const blocked = blockedText(await listedSources(supabase, post));
    if (blocked) go(`/articoli/${id}`, { error: `${BLOCKED_PREFIX}${blocked}. ${BLOCKED_SUFFIX}` });
  }

  const checks = await loadChecks(supabase, id);
  const saved = await saveDecisions(writer, formData, checks);
  if (saved) checks[checks.findIndex((c) => c.id === saved.id)] = saved;

  const hash = contentHash(post);
  let current = checks.find((c) => c.content_hash === hash) ?? null;
  // Rifà il controllo se il testo è cambiato, se l'ultimo tentativo è fallito
  // o se prima la chiave mancava e ora c'è.
  const retry =
    !current ||
    forceNew ||
    current.verdict === "error" ||
    (current.verdict === "unavailable" && mistralConfigured());
  if (retry) {
    // Il controllo dei link delle fonti parte insieme a quello dell'IA, solo
    // se il testo è cambiato dall'ultimo controllo dei link.
    const [fresh] = await Promise.all([
      newCheck(supabase, writer, id, post, checks),
      linkCheckIfChanged(supabase, writer, id, post),
    ]);
    if (!fresh) go(`/articoli/${id}`, { error: "Impossibile salvare il risultato del controllo. Riprova." });
    current = fresh;
  }
  if (!current) go(`/articoli/${id}`, { error: ERROR_MESSAGE });
  return { id, supabase, check: current };
}

// Il motivo, se il controllo non è partito per un limite di consumo.
function limitReason(check: AiCheck) {
  return check.blocking_reasons.find((r) => r.code === "limit")?.text ?? null;
}

async function submit(supabase: Db, id: number, message: string) {
  const { error } = await supabase.rpc("submit_post", { p_post_id: id });
  if (error) go(`/articoli/${id}`, { error: dbMessage(error, "Impossibile mandare in revisione.") });
  go(`/articoli/${id}`, { message });
}

// "Controlla ora": controllo su richiesta mentre si scrive.
export async function checkWithAi(formData: FormData) {
  const { id, check } = await prepareCheck(formData, { forceNew: true, stopIfBlocked: false });
  if (check.verdict === "pass") go(`/articoli/${id}`, { message: "Controllo superato: puoi mandare l'articolo in revisione." });
  if (check.verdict === "fail") go(`/articoli/${id}`, { error: FAIL_MESSAGE });
  if (check.verdict === "unavailable") {
    const limit = limitReason(check);
    go(`/articoli/${id}`, {
      error: limit
        ? `${limit} Puoi comunque mandare l'articolo in revisione: il revisore vedrà che non è stato controllato.`
        : "Il controllo IA non è attivo. Puoi comunque mandare l'articolo in revisione.",
    });
  }
  go(`/articoli/${id}`, { error: ERROR_MESSAGE });
}

export async function submitForReview(formData: FormData) {
  const { id, supabase, check } = await prepareCheck(formData, { forceNew: false, stopIfBlocked: true });
  switch (check.verdict) {
    case "pass":
      return submit(supabase, id, "Controllo superato. Articolo mandato in revisione.");
    case "fail":
      go(`/articoli/${id}`, { error: FAIL_MESSAGE });
    case "unavailable":
      if (!STANDARD.inviaSeIaNonDisponibile) {
        go(`/articoli/${id}`, { error: "Il controllo IA non è attivo e senza controllo non si può mandare in revisione. Avvisa l'amministratore." });
      }
      return submit(
        supabase,
        id,
        limitReason(check)
          ? "Articolo mandato in revisione senza controllo IA (limite di consumo raggiunto): il revisore lo vedrà."
          : "Articolo mandato in revisione. Il controllo IA non è attivo: il revisore lo vedrà.",
      );
    default:
      go(`/articoli/${id}`, { error: ERROR_MESSAGE });
  }
}

// Se l'IA non risponde, l'autore può mandare lo stesso: il revisore lo vede.
export async function submitWithoutAi(formData: FormData) {
  const id = postId(formData);
  const err = await saveDraft(id, formData);
  if (err) go(`/articoli/${id}`, { error: err });
  const supabase = await createClient();
  const post = await loadPost(supabase, id);
  if (!post) go("/articoli", { error: "Articolo non trovato." });
  const current = (await loadChecks(supabase, id)).find((c) => c.content_hash === contentHash(post));
  if (!STANDARD.inviaSeIaNonDisponibile || !current || (current.verdict !== "error" && current.verdict !== "unavailable")) {
    go(`/articoli/${id}`, { error: "Puoi mandare senza controllo solo quando il controllo automatico non risponde." });
  }
  return submit(supabase, id, "Articolo mandato in revisione senza controllo IA: il revisore lo vedrà.");
}

// "Applica accettate": scrive nel testo le correzioni accettate.
export async function applyAccepted(formData: FormData) {
  const id = postId(formData);
  const err = await saveDraft(id, formData);
  if (err) go(`/articoli/${id}`, { error: err });
  const writer = checksWriter(id);

  const supabase = await createClient();
  const post = await loadPost(supabase, id);
  if (!post) go("/articoli", { error: "Articolo non trovato." });
  const checks = await loadChecks(supabase, id);
  const check = await saveDecisions(writer, formData, checks);
  if (!check) go(`/articoli/${id}`, { error: "Controllo non trovato. Ricarica la pagina." });

  const accepted = check.suggestions.filter((s) => check.decisions[s.id] === "accepted");
  if (!accepted.length) {
    go(`/articoli/${id}`, { error: "Non hai accettato nessuna correzione. Scegli \"Accetta\" su quelle che vuoi applicare." });
  }

  const { text, result } = applySuggestions(post, accepted);
  const { data, error } = await supabase
    .from("posts")
    .update({ title: text.title, excerpt: text.excerpt, content: text.content, slug: slugify(text.title) })
    .eq("id", id)
    .eq("status", "draft")
    .select("id");
  if (error || !data?.length) go(`/articoli/${id}`, { error: "Impossibile applicare le correzioni." });

  const decisions = { ...check.decisions, ...result };
  const { verdict, reasons } = evaluate(check, decisions);
  await writer
    .from("post_ai_checks")
    .update({ decisions, verdict, blocking_reasons: reasons })
    .eq("id", check.id)
      .eq("post_id", check.post_id);

  const applied = Object.values(result).filter((r) => r === "applied").length;
  const missing = Object.values(result).filter((r) => r === "not_found").length;
  const msg =
    (applied === 1 ? "1 correzione applicata." : `${applied} correzioni applicate.`) +
    (missing ? ` ${missing === 1 ? "1 non è stata applicata" : `${missing} non sono state applicate`} perché quel pezzo di testo è cambiato.` : "") +
    " Quando clicchi \"Manda in revisione\" il testo viene ricontrollato.";
  go(`/articoli/${id}`, { message: msg });
}

// "Aggiungi link": l'autore incolla il link della fonte sotto la frase
// segnalata. Il link va nel testo subito dopo la frase, e la fonte mancante
// risulta sistemata. Si aggiungono tutti i link scritti nelle caselle.
export async function addSourceLinks(formData: FormData) {
  const id = postId(formData);
  const err = await saveDraft(id, formData);
  if (err) go(`/articoli/${id}`, { error: err });
  const writer = checksWriter(id);

  const supabase = await createClient();
  const post = await loadPost(supabase, id);
  if (!post) go("/articoli", { error: "Articolo non trovato." });
  const checks = await loadChecks(supabase, id);
  const check = await saveDecisions(writer, formData, checks);
  if (!check) go(`/articoli/${id}`, { error: "Controllo non trovato. Ricarica la pagina." });

  const items: { gap: AiSourceGap; url: string; label: string }[] = [];
  const problems: string[] = [];
  for (const gap of check.source_gaps ?? []) {
    if (check.decisions[gap.id] === "source_added") continue;
    const raw = text(formData.get(`src_${check.id}_${gap.id}_url`));
    if (!raw) continue;
    const res = cleanSourceUrl(raw);
    if ("error" in res) {
      const short = gap.frase.length > 50 ? `${gap.frase.slice(0, 50)}…` : gap.frase;
      problems.push(`Il link per “${short}” non va bene: ${res.error}`);
      continue;
    }
    items.push({ gap, url: res.url, label: cleanSourceLabel(text(formData.get(`src_${check.id}_${gap.id}_label`))) });
  }
  if (problems.length) go(`/articoli/${id}`, { error: problems.join("\n") });
  if (!items.length) {
    go(`/articoli/${id}`, { error: "Incolla il link nella casella \"Link della fonte\" sotto la frase, poi clicca \"Aggiungi link\"." });
  }

  const { text: updated, result } = insertSourceLinks(post, items);
  const added = items.filter((i) => result[i.gap.id] === "source_added");
  if (added.length) {
    const { data, error } = await supabase
      .from("posts")
      .update({ title: updated.title, excerpt: updated.excerpt, content: updated.content, slug: slugify(updated.title) })
      .eq("id", id)
      .eq("status", "draft")
      .select("id");
    if (error || !data?.length) go(`/articoli/${id}`, { error: "Impossibile aggiungere il link." });

    const decisions = { ...check.decisions };
    for (const i of added) decisions[i.gap.id] = "source_added";
    const { verdict, reasons } = evaluate(check, decisions);
    await writer
      .from("post_ai_checks")
      .update({ decisions, verdict, blocking_reasons: reasons })
      .eq("id", check.id)
      .eq("post_id", check.post_id);

    // Il link resta anche salvato come fonte strutturata sul controllo.
    const now = new Date().toISOString();
    const links: Record<string, AiSourceLink> = { ...(check.source_links ?? {}) };
    for (const i of added) links[i.gap.id] = { url: i.url, label: i.label, added_at: now };
    const { error: linkError } = await writer
      .from("post_ai_checks")
      .update({ source_links: links })
      .eq("id", check.id)
      .eq("post_id", check.post_id);
    if (linkError) console.error("[fonti] salvataggio link", linkError.message);
  }

  const missing = items.length - added.length;
  if (!added.length) {
    go(`/articoli/${id}`, {
      error: "Non trovo più la frase nel testo (forse l'hai cambiata). Aggiungi il link a mano subito dopo la frase, oppure clicca \"Controlla ora\".",
    });
  }
  const msg =
    (added.length === 1 ? "Link aggiunto nel testo, subito dopo la frase." : `${added.length} link aggiunti nel testo, subito dopo le frasi.`) +
    (missing ? ` ${missing === 1 ? "1 frase non l'ho più trovata" : `${missing} frasi non le ho più trovate`}: aggiungi quel link a mano.` : "") +
    " Quando clicchi \"Manda in revisione\" il testo viene ricontrollato.";
  go(`/articoli/${id}`, { message: msg });
}

export async function deleteDraft(formData: FormData) {
  const id = postId(formData);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("posts")
    .delete()
    .eq("id", id)
    .eq("status", "draft")
    .select("id");
  if (error || !data?.length) {
    go(`/articoli/${id}`, { error: "Impossibile eliminare la bozza." });
  }
  go("/articoli", { message: "Bozza eliminata." });
}

export async function approve(formData: FormData) {
  const id = postId(formData);
  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_post", {
    p_post_id: id,
    p_note: text(formData.get("note")),
  });
  if (error) go(`/articoli/${id}`, { error: dbMessage(error, "Impossibile pubblicare l'articolo.") });
  // Il sito pubblico mostra subito il nuovo articolo (home, categorie, RSS, sitemap).
  updateTag(PUBLIC_TAG);
  go("/revisione", { message: "Articolo approvato e pubblicato." });
}

// Il revisore sceglie categorie e tag di un articolo in revisione.
export async function updateTerms(formData: FormData) {
  const id = postId(formData);
  const supabase = await createClient();
  const err = await saveTerms(supabase, id, formData);
  if (err) go(`/articoli/${id}`, { error: err });
  updateTag(PUBLIC_TAG);
  go(`/articoli/${id}`, { message: "Categorie e tag salvati." });
}

export async function sendBack(formData: FormData) {
  const id = postId(formData);
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_changes", {
    p_post_id: id,
    p_note: text(formData.get("note")),
  });
  if (error) go(`/articoli/${id}`, { error: dbMessage(error, "Impossibile rimandare l'articolo.") });
  go("/revisione", { message: "Articolo rimandato all'autore." });
}

// ---------------------------------------------------------------------------
// Revisione assistita (revisore): l'IA rilegge l'articolo in revisione con la
// linea editoriale e prepara un report. Non cambia niente: decide il revisore.
// ---------------------------------------------------------------------------

export async function assistedReview(formData: FormData) {
  const id = postId(formData);
  const back = `/articoli/${id}`;
  const user = await getCurrentUser();
  if (!canReview(user)) go(back, { error: "Solo un revisore può chiedere la revisione assistita." });

  const supabase = await createClient();
  const { data: post } = await supabase
    .from("posts")
    .select("title, excerpt, content, status, author:authors(profile_id)")
    .eq("id", id)
    .maybeSingle();
  if (!post) go("/revisione", { error: "Articolo non trovato." });
  if (post.status !== "pending") go(back, { error: "La revisione assistita si usa solo sugli articoli in revisione." });
  const author = Array.isArray(post.author) ? post.author[0] : post.author;
  if (author?.profile_id === user.id && !isAdmin(user)) {
    go(back, { error: "Non puoi revisionare un tuo articolo: serve un altro revisore." });
  }

  const guidelines = await loadActiveGuidelines(supabase);
  let result = reviewPrecheck(post as PostText, guidelines);
  if (!result) {
    // Limiti di consumo: se sono raggiunti la revisione non parte.
    const gate = await startUsage(user.id, "revisione", id);
    if (!gate.ok) go(back, { error: gate.message });
    result = await runAssistedReview(post as PostText, guidelines, gate.ticket.meter);
    await gate.ticket.finish(result.status !== "error", result.status === "error" ? result.error : "");
  }
  const { data, error } = await supabase
    .from("post_ai_reviews")
    .insert({ post_id: id, ...result })
    .select("id, status")
    .single();
  if (error || !data) {
    console.error("[revisione-assistita] salvataggio", error?.message);
    go(back, { error: "Impossibile salvare la revisione assistita. Riprova." });
  }
  const status = (data as Pick<AiReview, "status">).status;
  if (status === "unavailable") go(back, { error: "La revisione assistita non è attiva (manca il servizio IA). Puoi revisionare a mano." });
  if (status === "error") go(back, { error: "Il servizio IA non ha risposto. Riprova tra un minuto con \"Rifai la revisione assistita\"." });
  go(back, { message: "Revisione assistita pronta: la trovi nel riquadro \"Revisione assistita\"." });
}

// ---------------------------------------------------------------------------
// Controllo dei link delle fonti ("Controlla i link")
// L'autore lo usa sulle sue bozze (salva prima il testo), il revisore sugli
// articoli in revisione di altri. Senza IA: non consuma niente.
// ---------------------------------------------------------------------------

export async function checkSourceLinks(formData: FormData) {
  const id = postId(formData);
  const back = `/articoli/${id}`;
  const user = await getCurrentUser();
  const supabase = await createClient();
  const { data: row } = await supabase
    .from("posts")
    .select("status, author:authors(profile_id)")
    .eq("id", id)
    .maybeSingle();
  if (!row) go("/articoli", { error: "Articolo non trovato." });
  const author = Array.isArray(row.author) ? row.author[0] : row.author;
  const mine = author?.profile_id === user.id;

  if (row.status === "draft") {
    if (!mine) go(back, { error: "Solo l'autore può controllare i link di una bozza." });
    // saveDraft con la sessione dell'utente: prova che la bozza è sua.
    const err = await saveDraft(id, formData);
    if (err) go(back, { error: err });
  } else if (row.status === "pending") {
    if (!canReview(user) || (mine && !isAdmin(user))) {
      go(back, { error: "Solo un altro revisore può controllare i link di un articolo in revisione." });
    }
  } else {
    go(back, { error: "Il controllo dei link si fa sulle bozze e sugli articoli in revisione." });
  }

  const writer = createAdminClient();
  if (!writer) go(back, { error: NO_WRITER_MESSAGE });
  const post = await loadPost(supabase, id);
  if (!post) go("/articoli", { error: "Articolo non trovato." });
  if (tooSoon(await latestLinkCheck(supabase, id), contentHash(post))) {
    go(back, { error: "Hai appena controllato i link di questo testo: riprova tra un minuto." });
  }
  const check = await runLinkCheck(writer, id, post, user.id);
  if (!check) go(back, { error: "Impossibile salvare il controllo dei link. Riprova." });
  const broken = check.results.filter((r) => r.status === "broken" || r.status === "unreachable").length;
  if (!check.results.length) go(back, { message: "Nel testo non ci sono link da controllare." });
  go(back, {
    message: broken
      ? `Link controllati: ${broken === 1 ? "1 non funziona" : `${broken} non funzionano`}. Li trovi nel riquadro "Fonti".`
      : "Link controllati: tutti rispondono (quelli da aprire a mano sono segnati).",
  });
}

// ---------------------------------------------------------------------------
// "Trasforma in articolo" (modalità appunti)
// Separato dal primo filtro: parte solo se l'autore lo sceglie, prepara
// un'anteprima e cambia il testo solo con "Usa questa bozza". Gli appunti
// originali restano in post_transforms e si possono rimettere.
// ---------------------------------------------------------------------------

const transformPath = (id: number) => `/articoli/${id}/trasforma`;

const TRANSFORM_MESSAGES: Record<Exclude<TransformStatus, "ok">, string> = {
  unavailable: "Le funzioni IA non sono attive su questo sito, quindi non posso trasformare gli appunti.",
  short: `Gli appunti sono troppo corti per farne un articolo: servono almeno ${STANDARD.trasformaMinParole} parole nel testo.`,
  long: `Gli appunti sono troppo lunghi: massimo ${STANDARD.maxCaratteri.toLocaleString("it-IT")} caratteri. Dividili in due articoli.`,
  error: "Il servizio IA non ha risposto. Riprova tra un minuto: il tuo testo non è cambiato.",
};

const TRANSFORM_COLUMNS =
  "id, post_id, status, notes_title, notes_excerpt, notes_content, notes_hash, draft_title, draft_excerpt, draft_content";

type TransformRow = {
  id: number;
  post_id: number;
  status: string;
  notes_title: string;
  notes_excerpt: string;
  notes_content: string;
  notes_hash: string;
  draft_title: string;
  draft_excerpt: string;
  draft_content: string;
};

function transformWriter(id: number): Writer {
  const admin = createAdminClient();
  if (!admin) {
    console.error("[trasforma] SUPABASE_SECRET_KEY mancante");
    go(`/articoli/${id}`, { error: NO_WRITER_MESSAGE.replace("Il controllo automatico", "\"Trasforma in articolo\"") });
  }
  return admin;
}

// Prova che l'articolo è una bozza dell'utente: un aggiornamento senza
// cambiamenti passa solo se le regole del database glielo permettono.
async function ownDraft(supabase: Db, id: number) {
  const post = await loadPost(supabase, id);
  if (!post) go("/articoli", { error: "Articolo non trovato." });
  const { data } = await supabase.from("posts").update({ title: post.title }).eq("id", id).eq("status", "draft").select("id");
  if (!data?.length) go(`/articoli/${id}`, { error: "Non puoi più modificare questo articolo." });
  return post;
}

async function loadTransform(supabase: Db, id: number, formData: FormData) {
  const t = Number(formData.get("transform_id"));
  if (!Number.isSafeInteger(t) || t <= 0) go(`/articoli/${id}`, { error: "Trasformazione non trovata." });
  const { data } = await supabase.from("post_transforms").select(TRANSFORM_COLUMNS).eq("id", t).eq("post_id", id).maybeSingle();
  if (!data) go(`/articoli/${id}`, { error: "Trasformazione non trovata." });
  return data as TransformRow;
}

// "Trasforma in articolo" nell'editor: salva quello che c'è scritto e apre
// la pagina di conferma.
export async function openTransform(formData: FormData) {
  const id = postId(formData);
  const err = await saveDraft(id, formData);
  if (err) go(`/articoli/${id}`, { error: err });
  redirect(transformPath(id));
}

// Dalla pagina nuovo articolo: prima crea la bozza, poi apre la conferma.
export async function createDraftAndTransform(formData: FormData) {
  const f = fields(formData);
  if (!f.content) go("/articoli/nuovo", { error: "Scrivi o detta prima i tuoi appunti nel campo Testo." });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_draft", {
    p_title: f.title,
    p_excerpt: f.excerpt,
    p_content: f.content,
    p_slug: f.slug,
  });
  if (error || data == null) {
    go("/articoli/nuovo", { error: error ? dbMessage(error, "Impossibile salvare la bozza.") : "Impossibile salvare la bozza." });
  }
  await saveTerms(supabase, Number(data), formData);
  redirect(transformPath(Number(data)));
}

// "Prepara l'anteprima" (e "Rifai la bozza"): chiama l'IA e salva la proposta.
export async function createTransform(formData: FormData) {
  const id = postId(formData);
  const supabase = await createClient();
  const post = await ownDraft(supabase, id);
  const writer = transformWriter(id);
  const userId = await currentUserId(supabase);
  if (!userId) go("/login", {});

  const lengthValue = text(formData.get("length"));
  const options: TransformOptions = {
    length: TRANSFORM_LENGTHS.includes(lengthValue as TransformLength) ? (lengthValue as TransformLength) : "normale",
    headings: formData.get("headings") === "on",
    note: text(formData.get("note")).slice(0, 1000),
  };

  const early = transformPrecheck(post);
  if (early) go(transformPath(id), { error: TRANSFORM_MESSAGES[early.status as Exclude<TransformStatus, "ok">] });

  const gate = await startUsage(userId, "trasformazione", id);
  if (!gate.ok) go(transformPath(id), { error: gate.message });
  const result = await runTransform(post, options, await loadActiveGuidelines(supabase), gate.ticket.meter);
  await gate.ticket.finish(result.status === "ok", result.status === "ok" ? "" : result.error);
  if (result.status !== "ok") go(transformPath(id), { error: TRANSFORM_MESSAGES[result.status] });

  // "Rifai la bozza": la proposta precedente è scartata.
  const previous = Number(formData.get("transform_id"));
  if (Number.isSafeInteger(previous) && previous > 0) {
    await writer.from("post_transforms").update({ status: "discarded" }).eq("id", previous).eq("post_id", id).eq("status", "proposed");
  }

  const { data, error } = await writer
    .from("post_transforms")
    .insert({
      post_id: id,
      created_by: userId,
      model: result.model,
      length: options.length,
      author_note: options.note,
      notes_title: post.title,
      notes_excerpt: post.excerpt,
      notes_content: post.content,
      notes_hash: contentHash(post),
      draft_title: result.draft.title,
      draft_excerpt: result.draft.excerpt,
      draft_content: result.draft.content,
      placeholders: result.placeholders,
      done: result.done,
      unused: result.unused,
      new_facts: result.new_facts,
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error("[trasforma] salvataggio", error?.message);
    go(transformPath(id), { error: "Impossibile salvare la bozza proposta. Riprova." });
  }
  go(transformPath(id), { t: String(data.id) });
}

// "Usa questa bozza": la bozza prende il posto del testo.
export async function applyTransform(formData: FormData) {
  const id = postId(formData);
  const supabase = await createClient();
  const post = await ownDraft(supabase, id);
  const t = await loadTransform(supabase, id, formData);
  const writer = transformWriter(id);
  if (t.status !== "proposed") go(`/articoli/${id}`, { error: "Questa bozza è già stata usata o scartata." });
  if (contentHash(post) !== t.notes_hash) {
    go(transformPath(id), {
      error: "Il testo è cambiato dopo l'anteprima, quindi non lo sostituisco. Prepara una nuova anteprima.",
    });
  }
  const { data, error } = await supabase
    .from("posts")
    .update({ title: t.draft_title, excerpt: t.draft_excerpt, content: t.draft_content, slug: slugify(t.draft_title) })
    .eq("id", id)
    .eq("status", "draft")
    .select("id");
  if (error || !data?.length) go(transformPath(id), { error: "Impossibile usare la bozza. Riprova." });
  await writer
    .from("post_transforms")
    .update({ status: "applied", applied_at: new Date().toISOString() })
    .eq("id", t.id)
    .eq("status", "proposed");
  go(`/articoli/${id}`, {
    message: "Hai usato la bozza proposta. Completa i punti segnati tra parentesi quadre, poi manda in revisione.",
  });
}

// "Scarta": il testo resta com'era.
export async function discardTransform(formData: FormData) {
  const id = postId(formData);
  const supabase = await createClient();
  await ownDraft(supabase, id);
  const t = await loadTransform(supabase, id, formData);
  const writer = transformWriter(id);
  await writer.from("post_transforms").update({ status: "discarded" }).eq("id", t.id).eq("status", "proposed");
  go(`/articoli/${id}`, { message: "Bozza scartata: il tuo testo non è cambiato." });
}

// "Rimetti gli appunti": torna al testo di prima della trasformazione.
export async function revertTransform(formData: FormData) {
  const id = postId(formData);
  const supabase = await createClient();
  await ownDraft(supabase, id);
  const t = await loadTransform(supabase, id, formData);
  const writer = transformWriter(id);
  if (t.status !== "applied") go(`/articoli/${id}`, { error: "Questi appunti sono già stati rimessi." });
  const { data, error } = await supabase
    .from("posts")
    .update({ title: t.notes_title, excerpt: t.notes_excerpt, content: t.notes_content, slug: slugify(t.notes_title) })
    .eq("id", id)
    .eq("status", "draft")
    .select("id");
  if (error || !data?.length) go(`/articoli/${id}`, { error: "Impossibile rimettere gli appunti. Riprova." });
  await writer
    .from("post_transforms")
    .update({ status: "reverted", reverted_at: new Date().toISOString() })
    .eq("id", t.id)
    .eq("status", "applied");
  go(`/articoli/${id}`, { message: "Ho rimesso i tuoi appunti al posto della bozza." });
}
