import "server-only";

import { createHash } from "node:crypto";
import { MistralError, mistralConfigured, mistralJson, mistralModel } from "./mistral";
import { REGOLE_FONTI, REGOLE_ORTOGRAFIA, STANDARD } from "./standards";
import type {
  AiCheck,
  AiDecision,
  AiField,
  AiReason,
  AiSourceGap,
  AiSuggestion,
  AiVerdict,
} from "./types";

export type PostText = { title: string; excerpt: string; content: string };

// Stessa impronta calcolata dal database (private.post_content_hash).
export function contentHash(p: PostText) {
  return createHash("md5")
    .update(`${p.title ?? ""}\n${p.excerpt ?? ""}\n${p.content ?? ""}`, "utf8")
    .digest("hex");
}

export function fieldText(p: PostText, campo: AiField) {
  return campo === "titolo" ? p.title : campo === "sommario" ? p.excerpt : p.content;
}

function countWords(s: string) {
  return (s.match(/[\p{L}\p{N}'’]+/gu) ?? []).length;
}

const FIELDS = ["titolo", "sommario", "testo"] as const;

// Schema JSON della risposta di Mistral (modalità strict).
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["sintesi", "correzioni", "fonti_mancanti"],
  properties: {
    sintesi: { type: "string", description: "Giudizio generale in una o due frasi, in italiano semplice." },
    correzioni: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["campo", "tipo", "gravita", "originale", "proposta", "motivo"],
        properties: {
          campo: { type: "string", enum: [...FIELDS] },
          tipo: { type: "string", enum: ["ortografia", "grammatica", "punteggiatura", "stile"] },
          gravita: { type: "string", enum: ["errore", "consiglio"] },
          originale: { type: "string", description: "Il pezzo di testo da cambiare, copiato ESATTAMENTE com'è nel campo." },
          proposta: { type: "string", description: "Lo stesso pezzo, corretto." },
          motivo: { type: "string", description: "Perché, in poche parole." },
        },
      },
    },
    fonti_mancanti: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["campo", "frase", "motivo", "gravita"],
        properties: {
          campo: { type: "string", enum: [...FIELDS] },
          frase: { type: "string", description: "L'affermazione senza fonte, copiata ESATTAMENTE dal testo." },
          motivo: { type: "string", description: "Che tipo di fonte serve, senza inventarla." },
          gravita: { type: "string", enum: ["bloccante", "consiglio"] },
        },
      },
    },
  },
} as const;

function systemPrompt() {
  return [
    "Sei il primo filtro della redazione di Immoderati, una testata giornalistica italiana.",
    "Controlli un articolo PRIMA che lo legga un revisore umano. Non pubblichi niente e non decidi niente: aiuti l'autore.",
    "",
    "ORTOGRAFIA E SINTASSI",
    ...REGOLE_ORTOGRAFIA.map((r) => `- ${r}`),
    "- Per ogni correzione, \"originale\" deve essere copiato carattere per carattere dal campo indicato, abbastanza lungo da essere riconoscibile (meglio 2-8 parole), e \"proposta\" è lo stesso pezzo corretto.",
    "- gravita \"errore\" = sbaglio vero (ortografia, grammatica). gravita \"consiglio\" = miglioramento facoltativo.",
    "",
    "FONTI",
    ...REGOLE_FONTI.map((r) => `- ${r}`),
    "- In \"frase\" copia esattamente l'affermazione dal testo.",
    "",
    "Scrivi tutto in italiano semplice. Se non trovi niente, restituisci liste vuote.",
  ].join("\n");
}

function userPrompt(p: PostText, rejected: { originale: string; proposta: string }[]) {
  const parts = [
    "Controlla questo articolo.",
    "",
    `<titolo>\n${p.title}\n</titolo>`,
    `<sommario>\n${p.excerpt}\n</sommario>`,
    `<testo>\n${p.content}\n</testo>`,
  ];
  if (rejected.length) {
    parts.push(
      "",
      "L'autore ha già rifiutato queste correzioni: sono scelte volute, NON riproporle.",
      ...rejected.slice(0, 50).map((r) => `- "${r.originale}" → "${r.proposta}"`),
    );
  }
  return parts.join("\n");
}

function context(text: string, pos: number, len: number) {
  const start = Math.max(0, pos - 40);
  const end = Math.min(text.length, pos + len + 40);
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`.replace(/\s+/g, " ");
}

type RawSuggestion = Omit<AiSuggestion, "id" | "posizione" | "contesto">;
type RawGap = Omit<AiSourceGap, "id" | "posizione">;

function asArray(v: unknown): Record<string, unknown>[] {
  return Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : [];
}
const str = (v: unknown) => (typeof v === "string" ? v : "");

// Tiene solo i suggerimenti che si ritrovano davvero nel testo.
function normalize(raw: unknown, p: PostText, rejected: { originale: string; proposta: string }[]) {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rejectedKeys = new Set(rejected.map((r) => `${r.originale}\u0000${r.proposta}`));
  const seen = new Set<string>();

  const suggestions: AiSuggestion[] = [];
  for (const s of asArray(obj.correzioni) as unknown as RawSuggestion[]) {
    const campo = FIELDS.includes(s.campo) ? s.campo : null;
    const originale = str(s.originale);
    const proposta = str(s.proposta);
    if (!campo || !originale.trim() || originale === proposta) continue;
    if (rejectedKeys.has(`${originale}\u0000${proposta}`)) continue;
    const text = fieldText(p, campo);
    const posizione = text.indexOf(originale);
    if (posizione < 0) continue;
    const key = `${campo}:${posizione}:${originale}`;
    if (seen.has(key)) continue;
    seen.add(key);
    suggestions.push({
      id: "",
      campo,
      tipo: ["ortografia", "grammatica", "punteggiatura", "stile"].includes(s.tipo) ? s.tipo : "stile",
      gravita: s.gravita === "errore" ? "errore" : "consiglio",
      originale,
      proposta,
      motivo: str(s.motivo).slice(0, 300),
      posizione,
      contesto: context(text, posizione, originale.length),
    });
  }
  const order = (x: { campo: AiField; posizione: number }) => FIELDS.indexOf(x.campo) * 1e9 + x.posizione;
  suggestions.sort((a, b) => (a.gravita === b.gravita ? 0 : a.gravita === "errore" ? -1 : 1) || order(a) - order(b));
  const kept = suggestions.slice(0, STANDARD.maxSuggerimenti).sort((a, b) => order(a) - order(b));
  kept.forEach((s, i) => (s.id = `s${i + 1}`));

  const gaps: AiSourceGap[] = [];
  for (const g of asArray(obj.fonti_mancanti) as unknown as RawGap[]) {
    const campo = FIELDS.includes(g.campo) ? g.campo : null;
    const frase = str(g.frase).trim();
    if (!campo || !frase) continue;
    const posizione = fieldText(p, campo).indexOf(frase);
    gaps.push({
      id: "",
      campo,
      frase: frase.slice(0, 600),
      motivo: str(g.motivo).slice(0, 300),
      gravita: g.gravita === "bloccante" ? "bloccante" : "consiglio",
      posizione,
    });
  }
  gaps.sort((a, b) => order(a) - order(b));
  gaps.forEach((g, i) => (g.id = `f${i + 1}`));

  return { summary: str(obj.sintesi).slice(0, 600), suggestions: kept, gaps };
}

// Motivi di blocco che non dipendono dalle scelte dell'autore.
function fixedReasons(p: PostText, gaps: AiSourceGap[]): AiReason[] {
  const reasons: AiReason[] = [];
  const words = countWords(p.content);
  if (words < STANDARD.minParole) {
    reasons.push({
      code: "short",
      text: `L'articolo è troppo corto: servono almeno ${STANDARD.minParole} parole nel testo (ora sono ${words}).`,
    });
  }
  const blockingGaps = gaps.filter((g) => g.gravita === "bloccante").length;
  if (STANDARD.fontiMancantiBloccanti && blockingGaps) {
    reasons.push({
      code: "sources",
      text:
        blockingGaps === 1
          ? "Manca la fonte per 1 affermazione importante: aggiungila nel testo (un link, o chi lo dice)."
          : `Mancano le fonti per ${blockingGaps} affermazioni importanti: aggiungile nel testo (un link, o chi lo dice).`,
    });
  }
  return reasons;
}

// Ricalcola il verdetto dopo le scelte dell'autore (accetta/rifiuta).
export function evaluate(
  check: Pick<AiCheck, "verdict" | "blocking_reasons" | "suggestions">,
  decisions: Record<string, AiDecision>,
): { verdict: AiVerdict; reasons: AiReason[] } {
  if (check.verdict === "unavailable" || check.verdict === "error") {
    return { verdict: check.verdict, reasons: check.blocking_reasons };
  }
  const reasons = check.blocking_reasons.filter((r) => r.code !== "errors");
  const open = check.suggestions.filter(
    (s) => s.gravita === "errore" && decisions[s.id] !== "rejected" && decisions[s.id] !== "applied",
  ).length;
  if (open > STANDARD.maxErroriAperti) {
    reasons.push({
      code: "errors",
      text:
        open === 1
          ? "C'è 1 errore di ortografia o grammatica: accetta la correzione oppure rifiutala."
          : `Ci sono ${open} errori di ortografia o grammatica: accetta o rifiuta ogni correzione.`,
    });
  }
  return { verdict: reasons.length ? "fail" : "pass", reasons };
}

export type NewCheck = Omit<AiCheck, "id" | "post_id" | "created_at" | "content_hash" | "decisions">;

// Esegue il controllo. Non lancia mai errori: in caso di problemi restituisce
// un controllo "unavailable" o "error", così l'articolo non resta bloccato.
export async function runCheck(
  p: PostText,
  rejected: { originale: string; proposta: string }[],
): Promise<NewCheck> {
  const base = { model: "", summary: "", suggestions: [], source_gaps: [], error: "" };
  const length = p.title.length + p.excerpt.length + p.content.length;
  if (length > STANDARD.maxCaratteri) {
    return {
      ...base,
      verdict: "fail",
      blocking_reasons: [
        {
          code: "long",
          text: `L'articolo è troppo lungo per il controllo: massimo ${STANDARD.maxCaratteri.toLocaleString("it-IT")} caratteri (ora ${length.toLocaleString("it-IT")}). Dividilo in due articoli.`,
        },
      ],
    };
  }

  if (!mistralConfigured()) {
    return {
      ...base,
      verdict: "unavailable",
      blocking_reasons: [{ code: "unavailable", text: "Il controllo IA non è attivo." }],
      error: "MISTRAL_API_KEY mancante",
    };
  }

  try {
    const raw = await mistralJson(
      [
        { role: "system", content: systemPrompt() },
        { role: "user", content: userPrompt(p, rejected) },
      ],
      "primo_filtro",
      SCHEMA as unknown as Record<string, unknown>,
    );
    const { summary, suggestions, gaps } = normalize(raw, p, rejected);
    const draft = { verdict: "pass" as AiVerdict, blocking_reasons: fixedReasons(p, gaps), suggestions };
    const { verdict, reasons } = evaluate(draft, {});
    return {
      model: mistralModel(),
      summary,
      suggestions,
      source_gaps: gaps,
      verdict,
      blocking_reasons: reasons,
      error: "",
    };
  } catch (e) {
    const err = e instanceof MistralError ? e : new MistralError("Errore imprevisto.", String(e));
    console.error("[primo-filtro]", err.message, err.detail);
    return {
      ...base,
      model: mistralModel(),
      verdict: "error",
      blocking_reasons: [{ code: "unavailable", text: err.message }],
      error: `${err.message} ${err.detail}`.slice(0, 1000),
    };
  }
}

// Applica le correzioni accettate al testo. Restituisce il nuovo testo e,
// per ogni correzione, se è stata applicata o non è più stata trovata.
export function applySuggestions(p: PostText, accepted: AiSuggestion[]) {
  const out: PostText = { ...p };
  const result: Record<string, AiDecision> = {};
  for (const campo of FIELDS) {
    const list = accepted.filter((s) => s.campo === campo).sort((a, b) => b.posizione - a.posizione);
    let text = fieldText(out, campo);
    for (const s of list) {
      let pos = text.slice(s.posizione, s.posizione + s.originale.length) === s.originale ? s.posizione : -1;
      if (pos < 0) pos = text.indexOf(s.originale);
      if (pos < 0) {
        result[s.id] = "not_found";
        continue;
      }
      text = text.slice(0, pos) + s.proposta + text.slice(pos + s.originale.length);
      result[s.id] = "applied";
    }
    if (campo === "titolo") out.title = text;
    else if (campo === "sommario") out.excerpt = text;
    else out.content = text;
  }
  return { text: out, result };
}
