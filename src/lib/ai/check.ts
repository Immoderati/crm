import "server-only";

import { createHash } from "node:crypto";
import { MistralError, mistralConfigured, mistralJson, mistralModel, type UsageMeter } from "./mistral";
import { REGOLE_FONTI, REGOLE_ORTOGRAFIA, STANDARD } from "./standards";
import { WEAK_SOURCES_SCHEMA, WEAK_SOURCE_RULES, normalizeWeakSources } from "./sources";
import {
  GUIDELINE_FINDINGS_SCHEMA,
  GUIDELINE_RULES,
  guidelinesPrompt,
  normalizeFindings,
} from "./guidelines";
import type {
  AiCheck,
  AiDecision,
  AiField,
  AiGuidelineFinding,
  AiReason,
  AiSourceGap,
  AiSuggestion,
  AiVerdict,
  AiWeakSource,
  Guidelines,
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
// Con la linea editoriale si aggiunge la lista "linea_editoriale".
function schema(withGuidelines: boolean) {
  if (!withGuidelines) return SCHEMA;
  return {
    ...SCHEMA,
    required: [...SCHEMA.required, "linea_editoriale"],
    properties: { ...SCHEMA.properties, linea_editoriale: GUIDELINE_FINDINGS_SCHEMA },
  };
}

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["sintesi", "correzioni", "fonti_mancanti", "fonti_deboli"],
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
    fonti_deboli: WEAK_SOURCES_SCHEMA,
  },
} as const;

function systemPrompt(guidelines: Guidelines | null) {
  const extra = guidelines
    ? [
        "",
        "LINEA EDITORIALE",
        "Controlla anche che l'articolo rispetti la linea editoriale qui sotto e metti i rilievi in \"linea_editoriale\". Sono avvisi per l'autore.",
        ...GUIDELINE_RULES.map((r) => `- ${r}`),
        "",
        guidelinesPrompt(guidelines),
      ]
    : [];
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
    "FONTI DEBOLI (lista \"fonti_deboli\": solo avvisi per l'autore, non fermano l'articolo)",
    ...WEAK_SOURCE_RULES.map((r) => `- ${r}`),
    "",
    "Scrivi tutto in italiano semplice. Se non trovi niente, restituisci liste vuote.",
    ...extra,
  ].join("\n");
}

export type AddedSource = { frase: string; url: string };

function userPrompt(
  p: PostText,
  rejected: { originale: string; proposta: string }[],
  added: AddedSource[],
) {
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
  if (added.length) {
    parts.push(
      "",
      "L'autore ha già aggiunto un link come fonte per queste affermazioni (lo trovi nel testo, tra parentesi dopo la frase): sono coperte, NON segnalarle di nuovo.",
      ...added.slice(0, 50).map((a) => `- "${a.frase}" → ${a.url}`),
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

  const weak = normalizeWeakSources(obj.fonti_deboli, STANDARD.maxFontiDeboli);
  return { summary: str(obj.sintesi).slice(0, 600), suggestions: kept, gaps, weak };
}

// Motivi di blocco che non dipendono dalle scelte dell'autore.
function fixedReasons(p: PostText): AiReason[] {
  const reasons: AiReason[] = [];
  const words = countWords(p.content);
  if (words < STANDARD.minParole) {
    reasons.push({
      code: "short",
      text: `L'articolo è troppo corto: servono almeno ${STANDARD.minParole} parole nel testo (ora sono ${words}).`,
    });
  }
  return reasons;
}

// Ricalcola il verdetto dopo le scelte dell'autore (accetta/rifiuta).
export function evaluate(
  check: Pick<AiCheck, "verdict" | "blocking_reasons" | "suggestions" | "source_gaps" | "guideline_findings">,
  decisions: Record<string, AiDecision>,
): { verdict: AiVerdict; reasons: AiReason[] } {
  if (check.verdict === "unavailable" || check.verdict === "error") {
    return { verdict: check.verdict, reasons: check.blocking_reasons };
  }
  const reasons = check.blocking_reasons.filter(
    (r) => r.code !== "errors" && r.code !== "sources" && r.code !== "guidelines",
  );
  // Linea editoriale: di norma solo avvisi. Blocca solo se lo dice STANDARD.
  if (STANDARD.lineaEditorialeBloccante) {
    const important = (check.guideline_findings ?? []).filter((f) => f.gravita === "importante").length;
    if (important) {
      reasons.push({
        code: "guidelines",
        text:
          important === 1
            ? "L'articolo non rispetta 1 regola importante della linea editoriale: sistemala nel testo e ricontrolla."
            : `L'articolo non rispetta ${important} regole importanti della linea editoriale: sistemale nel testo e ricontrolla.`,
      });
    }
  }
  // Una fonte mancante è risolta quando l'autore ci ha incollato un link.
  const gaps = (check.source_gaps ?? []).filter(
    (g) => g.gravita === "bloccante" && decisions[g.id] !== "source_added",
  ).length;
  if (STANDARD.fontiMancantiBloccanti && gaps) {
    reasons.push({
      code: "sources",
      text:
        gaps === 1
          ? "Manca la fonte per 1 affermazione importante: incolla il link con \"Aggiungi link\", oppure scrivi nel testo chi lo dice."
          : `Mancano le fonti per ${gaps} affermazioni importanti: incolla i link con "Aggiungi link", oppure scrivi nel testo chi lo dice.`,
    });
  }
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

export type NewCheck = Omit<AiCheck, "id" | "post_id" | "created_at" | "content_hash" | "decisions" | "source_links">;

// Le colonne della linea editoriale si scrivono solo se c'è un documento:
// così, prima della migrazione, il salvataggio funziona come prima.
function checkBase(guidelines: Guidelines | null) {
  const g = guidelines ? { guidelines_version_id: guidelines.id, guideline_findings: [] as AiGuidelineFinding[] } : {};
  return {
    g,
    base: { model: "", summary: "", suggestions: [], source_gaps: [], weak_sources: [] as AiWeakSource[], error: "", ...g },
  };
}

// Esito senza chiamare l'IA perché un limite di consumo è raggiunto
// (src/lib/ai/usage.ts). Vale come "IA non disponibile": l'autore può
// mandare lo stesso, il revisore lo vede.
export function limitedCheck(message: string, guidelines: Guidelines | null = null): NewCheck {
  return {
    ...checkBase(guidelines).base,
    verdict: "unavailable",
    blocking_reasons: [{ code: "limit", text: message }],
    error: `Limite di consumo: ${message}`.slice(0, 1000),
  };
}

// I casi in cui il controllo si decide senza chiamare l'IA (testo troppo
// lungo, IA spenta). Restituisce null se serve davvero l'IA: solo allora si
// conta un consumo.
export function precheck(p: PostText, guidelines: Guidelines | null = null): NewCheck | null {
  const { base } = checkBase(guidelines);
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
  return null;
}

// Esegue il controllo. Non lancia mai errori: in caso di problemi restituisce
// un controllo "unavailable" o "error", così l'articolo non resta bloccato.
// "meter" riceve i token consumati (registro dei consumi).
export async function runCheck(
  p: PostText,
  rejected: { originale: string; proposta: string }[],
  added: AddedSource[] = [],
  guidelines: Guidelines | null = null,
  meter?: UsageMeter,
): Promise<NewCheck> {
  const early = precheck(p, guidelines);
  if (early) return early;
  const { g, base } = checkBase(guidelines);

  try {
    const raw = await mistralJson(
      [
        { role: "system", content: systemPrompt(guidelines) },
        { role: "user", content: userPrompt(p, rejected, added) },
      ],
      "primo_filtro",
      schema(Boolean(guidelines)) as unknown as Record<string, unknown>,
      { onUsage: meter },
    );
    const { summary, suggestions, gaps, weak } = normalize(raw, p, rejected);
    const findings = guidelines
      ? normalizeFindings(
          (raw as Record<string, unknown> | null)?.linea_editoriale,
          (c) => fieldText(p, c),
          guidelines,
          STANDARD.maxRilievi,
        )
      : [];
    const draft = {
      verdict: "pass" as AiVerdict,
      blocking_reasons: fixedReasons(p),
      suggestions,
      source_gaps: gaps,
      guideline_findings: findings,
    };
    const { verdict, reasons } = evaluate(draft, {});
    return {
      ...g,
      ...(guidelines ? { guideline_findings: findings } : {}),
      model: mistralModel(),
      summary,
      suggestions,
      source_gaps: gaps,
      weak_sources: weak,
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

// ---------------------------------------------------------------------------
// Fonti aggiunte dall'autore ("Aggiungi link")
// ---------------------------------------------------------------------------

// Controlla il link incollato. Restituisce l'indirizzo pulito o un errore.
export function cleanSourceUrl(raw: string): { url: string } | { error: string } {
  let v = raw.trim().replace(/^<|>$/g, "");
  if (!v) return { error: "vuoto" };
  if (/\s/.test(v)) return { error: "Un link non può contenere spazi." };
  if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = `https://${v.replace(/^\/+/, "")}`;
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return { error: "Non sembra un link. Copialo dalla barra degli indirizzi (inizia con https://)." };
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return { error: "Il link deve iniziare con https:// o http://." };
  if (!u.hostname.includes(".") || u.hostname.endsWith(".")) return { error: "Il link non ha un indirizzo valido (es. www.istat.it)." };
  if (u.username || u.password) return { error: "Il link non deve contenere nome utente o password." };
  // Le parentesi nel link confonderebbero "(fonte: …)" nel testo.
  const url = u.href.replace(/\(/g, "%28").replace(/\)/g, "%29");
  if (url.length > 2000) return { error: "Il link è troppo lungo." };
  return { url };
}

export function cleanSourceLabel(raw: string) {
  return raw.replace(/[()\[\]\n\r\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

// Scrive "(fonte: etichetta, link)" subito dopo la frase segnalata,
// prima del punto finale se la frase finisce con un punto.
// Per il titolo il link non va nel titolo: va in fondo al testo.
export function insertSourceLinks(
  p: PostText,
  items: { gap: AiSourceGap; url: string; label: string }[],
) {
  const out: PostText = { ...p };
  const result: Record<string, "source_added" | "not_found"> = {};
  for (const i of items.filter((x) => x.gap.campo === "titolo")) {
    const line = `Fonte per il titolo ("${i.gap.frase}"): ${i.label ? `${i.label}, ` : ""}${i.url}`;
    out.content = out.content ? `${out.content.replace(/\s+$/, "")}\n\n${line}` : line;
    result[i.gap.id] = "source_added";
  }
  for (const campo of ["sommario", "testo"] as const) {
    let text = fieldText(out, campo);
    const found = items
      .filter((i) => i.gap.campo === campo)
      .map((i) => {
        const g = i.gap;
        const at = g.posizione >= 0 && text.slice(g.posizione, g.posizione + g.frase.length) === g.frase
          ? g.posizione
          : text.indexOf(g.frase);
        return { ...i, at };
      });
    for (const i of found.filter((x) => x.at < 0)) result[i.gap.id] = "not_found";
    // Dalla fine all'inizio, così le posizioni restano giuste.
    for (const i of found.filter((x) => x.at >= 0).sort((a, b) => b.at - a.at)) {
      let end = i.at + i.gap.frase.length;
      while (end > i.at && /[.!?…;:,\s]/.test(text[end - 1])) end--;
      const note = ` (fonte: ${i.label ? `${i.label}, ` : ""}${i.url})`;
      text = text.slice(0, end) + note + text.slice(end);
      result[i.gap.id] = "source_added";
    }
    if (campo === "sommario") out.excerpt = text;
    else out.content = text;
  }
  return { text: out, result };
}
