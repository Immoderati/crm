"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { slugify } from "@/lib/posts";
import { applySuggestions, contentHash, evaluate, runCheck, type PostText } from "@/lib/ai/check";
import { mistralConfigured } from "@/lib/ai/mistral";
import { STANDARD } from "@/lib/ai/standards";
import { AI_CHECK_COLUMNS, type AiCheck } from "@/lib/ai/types";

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
async function saveDecisions(supabase: Db, formData: FormData, checks: AiCheck[]) {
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
    await supabase
      .from("post_ai_checks")
      .update({ decisions, verdict, blocking_reasons: reasons })
      .eq("id", check.id);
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

async function newCheck(supabase: Db, id: number, post: PostText, checks: AiCheck[]) {
  const result = await runCheck(post, rejectedPairs(checks));
  const { data, error } = await supabase
    .from("post_ai_checks")
    .insert({ post_id: id, ...result })
    .select(AI_CHECK_COLUMNS)
    .single();
  if (error) {
    console.error("[primo-filtro] salvataggio", error.message);
    return null;
  }
  return data as AiCheck;
}

const FAIL_MESSAGE =
  "Il primo filtro ha trovato cose da sistemare prima della revisione: le trovi nel riquadro \"Primo filtro\".";
const ERROR_MESSAGE =
  "Il controllo automatico non ha risposto. Riprova tra un minuto. Se non funziona ancora, usa \"Manda senza controllo\".";

// Prepara il controllo sul testo attuale: salva la bozza e le scelte, e se
// serve chiede un nuovo controllo all'IA.
async function prepareCheck(formData: FormData, { forceNew }: { forceNew: boolean }) {
  const id = postId(formData);
  const err = await saveDraft(id, formData);
  if (err) go(`/articoli/${id}`, { error: err });

  const supabase = await createClient();
  const post = await loadPost(supabase, id);
  if (!post) go("/articoli", { error: "Articolo non trovato." });

  const checks = await loadChecks(supabase, id);
  const saved = await saveDecisions(supabase, formData, checks);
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
    const fresh = await newCheck(supabase, id, post, checks);
    if (!fresh) go(`/articoli/${id}`, { error: "Impossibile salvare il risultato del controllo. Riprova." });
    current = fresh;
  }
  if (!current) go(`/articoli/${id}`, { error: ERROR_MESSAGE });
  return { id, supabase, check: current };
}

async function submit(supabase: Db, id: number, message: string) {
  const { error } = await supabase.rpc("submit_post", { p_post_id: id });
  if (error) go(`/articoli/${id}`, { error: dbMessage(error, "Impossibile mandare in revisione.") });
  go(`/articoli/${id}`, { message });
}

// "Controlla ora": controllo su richiesta mentre si scrive.
export async function checkWithAi(formData: FormData) {
  const { id, check } = await prepareCheck(formData, { forceNew: true });
  if (check.verdict === "pass") go(`/articoli/${id}`, { message: "Controllo superato: puoi mandare l'articolo in revisione." });
  if (check.verdict === "fail") go(`/articoli/${id}`, { error: FAIL_MESSAGE });
  if (check.verdict === "unavailable") {
    go(`/articoli/${id}`, { error: "Il controllo IA non è attivo. Puoi comunque mandare l'articolo in revisione." });
  }
  go(`/articoli/${id}`, { error: ERROR_MESSAGE });
}

export async function submitForReview(formData: FormData) {
  const { id, supabase, check } = await prepareCheck(formData, { forceNew: false });
  switch (check.verdict) {
    case "pass":
      return submit(supabase, id, "Controllo superato. Articolo mandato in revisione.");
    case "fail":
      go(`/articoli/${id}`, { error: FAIL_MESSAGE });
    case "unavailable":
      if (!STANDARD.inviaSeIaNonDisponibile) {
        go(`/articoli/${id}`, { error: "Il controllo IA non è attivo e senza controllo non si può mandare in revisione. Avvisa l'amministratore." });
      }
      return submit(supabase, id, "Articolo mandato in revisione. Il controllo IA non è attivo: il revisore lo vedrà.");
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

  const supabase = await createClient();
  const post = await loadPost(supabase, id);
  if (!post) go("/articoli", { error: "Articolo non trovato." });
  const checks = await loadChecks(supabase, id);
  const check = await saveDecisions(supabase, formData, checks);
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
  await supabase
    .from("post_ai_checks")
    .update({ decisions, verdict, blocking_reasons: reasons })
    .eq("id", check.id);

  const applied = Object.values(result).filter((r) => r === "applied").length;
  const missing = Object.values(result).filter((r) => r === "not_found").length;
  const msg =
    (applied === 1 ? "1 correzione applicata." : `${applied} correzioni applicate.`) +
    (missing ? ` ${missing === 1 ? "1 non è stata applicata" : `${missing} non sono state applicate`} perché quel pezzo di testo è cambiato.` : "") +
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
  go("/revisione", { message: "Articolo approvato e pubblicato." });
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
