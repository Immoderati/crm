import "server-only";

import { fieldText, type PostText } from "./check";
import {
  GUIDELINE_FINDINGS_SCHEMA,
  GUIDELINE_RULES,
  guidelinesPrompt,
  normalizeFindings,
} from "./guidelines";
import { MistralError, mistralConfigured, mistralJson, mistralReviewModel, type UsageMeter } from "./mistral";
import { STANDARD } from "./standards";
import type { AiField, AiReview, AiToVerify, AiWeakSource, Guidelines } from "./types";

// ============================================================================
// REVISIONE ASSISTITA (per il revisore)
// L'IA rilegge l'articolo in revisione e prepara un report per il revisore:
//   - violazioni della linea editoriale, con la regola citata;
//   - punti da verificare (fatti, numeri, nomi, date, citazioni);
//   - fonti deboli (c'è una fonte, ma è poco solida).
// Non cambia il testo, non cambia lo stato, non pubblica: decide il revisore.
// ============================================================================

const FIELDS = ["titolo", "sommario", "testo"] as const;
const MAX_PUNTI = 20;

const BASE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["sintesi", "da_verificare", "fonti_deboli"],
  properties: {
    sintesi: { type: "string", description: "Giudizio per il revisore in due o tre frasi." },
    da_verificare: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["campo", "frase", "motivo"],
        properties: {
          campo: { type: "string", enum: [...FIELDS] },
          frase: { type: "string", description: "L'affermazione, copiata esattamente dal testo." },
          motivo: { type: "string", description: "Cosa controllare e perché." },
        },
      },
    },
    fonti_deboli: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["campo", "frase", "fonte", "motivo"],
        properties: {
          campo: { type: "string", enum: [...FIELDS] },
          frase: { type: "string", description: "L'affermazione, copiata esattamente dal testo." },
          fonte: { type: "string", description: "La fonte citata nel testo (link o nome)." },
          motivo: { type: "string", description: "Perché la fonte è debole." },
        },
      },
    },
  },
} as const;

function schema(withGuidelines: boolean) {
  if (!withGuidelines) return BASE_SCHEMA;
  return {
    ...BASE_SCHEMA,
    required: [...BASE_SCHEMA.required, "violazioni"],
    properties: { ...BASE_SCHEMA.properties, violazioni: GUIDELINE_FINDINGS_SCHEMA },
  };
}

function systemPrompt(guidelines: Guidelines | null) {
  return [
    "Sei l'assistente del revisore nella redazione di Immoderati, una testata giornalistica italiana.",
    "Il revisore sta per decidere se pubblicare un articolo. Tu prepari un report che lo aiuta a decidere. Non decidi, non pubblichi e non riscrivi l'articolo.",
    "",
    ...(guidelines
      ? [
          "1. VIOLAZIONI DELLA LINEA EDITORIALE (lista \"violazioni\")",
          ...GUIDELINE_RULES.map((r) => `- ${r}`),
          "",
        ]
      : []),
    "2. PUNTI DA VERIFICARE (lista \"da_verificare\")",
    "- Le affermazioni che il revisore dovrebbe controllare prima di pubblicare: numeri, statistiche, date, nomi e ruoli di persone, citazioni tra virgolette, accuse.",
    "- Al massimo le 15 più importanti. Non elencare fatti notissimi o opinioni dichiarate dell'autore.",
    "",
    "3. FONTI DEBOLI (lista \"fonti_deboli\")",
    "- Affermazioni che hanno una fonte, ma la fonte è poco solida: anonima o vaga (\"si dice\", \"secondo alcuni\"), un post sui social, un blog personale, una fonte di parte su un fatto che la riguarda, un link che non sembra pertinente.",
    "- Non puoi aprire i link: giudica solo da quello che c'è scritto. Non dire mai che una fonte è falsa.",
    "- Non inventare fonti e non proporre link.",
    "",
    "Copia le frasi ESATTAMENTE dall'articolo. Scrivi in italiano semplice. Se non trovi niente, restituisci liste vuote.",
    ...(guidelines ? ["", guidelinesPrompt(guidelines)] : []),
  ].join("\n");
}

function userPrompt(p: PostText) {
  return [
    "Prepara il report per il revisore su questo articolo.",
    "",
    `<titolo>\n${p.title}\n</titolo>`,
    `<sommario>\n${p.excerpt}\n</sommario>`,
    `<testo>\n${p.content}\n</testo>`,
  ].join("\n");
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const items = (v: unknown) =>
  (Array.isArray(v) ? v : []).filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object");
const field = (v: unknown) => FIELDS.find((f) => f === v) as AiField | undefined;

export type NewReview = Omit<AiReview, "id" | "post_id" | "created_by" | "created_at" | "content_hash">;

function reviewBase(guidelines: Guidelines | null): NewReview {
  return {
    guidelines_version_id: guidelines?.id ?? null,
    status: "ok",
    model: "",
    summary: "",
    violations: [],
    to_verify: [],
    weak_sources: [],
    error: "",
  };
}

// I casi in cui la revisione si decide senza chiamare l'IA. null = serve l'IA
// (e solo allora si conta un consumo).
export function reviewPrecheck(p: PostText, guidelines: Guidelines | null): NewReview | null {
  const base = reviewBase(guidelines);
  if (!mistralConfigured()) {
    return { ...base, status: "unavailable", error: "MISTRAL_API_KEY mancante" };
  }
  const length = p.title.length + p.excerpt.length + p.content.length;
  if (length > STANDARD.maxCaratteri) {
    return { ...base, status: "error", error: "L'articolo è troppo lungo per la revisione assistita." };
  }
  return null;
}

// Esegue la revisione assistita. Non lancia mai errori.
export async function runAssistedReview(
  p: PostText,
  guidelines: Guidelines | null,
  meter?: UsageMeter,
): Promise<NewReview> {
  const early = reviewPrecheck(p, guidelines);
  if (early) return early;
  const base = reviewBase(guidelines);

  try {
    const raw = (await mistralJson(
      [
        { role: "system", content: systemPrompt(guidelines) },
        { role: "user", content: userPrompt(p) },
      ],
      "revisione_assistita",
      schema(Boolean(guidelines)) as unknown as Record<string, unknown>,
      { onUsage: meter, model: mistralReviewModel() },
    )) as Record<string, unknown> | null;

    const to_verify: AiToVerify[] = [];
    for (const r of items(raw?.da_verificare)) {
      const campo = field(r.campo);
      const frase = str(r.frase);
      if (campo && frase) to_verify.push({ id: "", campo, frase: frase.slice(0, 600), motivo: str(r.motivo).slice(0, 300) });
    }
    const weak_sources: AiWeakSource[] = [];
    for (const r of items(raw?.fonti_deboli)) {
      const campo = field(r.campo);
      const frase = str(r.frase);
      if (campo && frase) {
        weak_sources.push({
          id: "",
          campo,
          frase: frase.slice(0, 600),
          fonte: str(r.fonte).slice(0, 300),
          motivo: str(r.motivo).slice(0, 300),
        });
      }
    }
    to_verify.splice(MAX_PUNTI);
    weak_sources.splice(MAX_PUNTI);
    to_verify.forEach((x, i) => (x.id = `v${i + 1}`));
    weak_sources.forEach((x, i) => (x.id = `w${i + 1}`));

    return {
      ...base,
      model: mistralReviewModel(),
      summary: str(raw?.sintesi).slice(0, 800),
      violations: guidelines
        ? normalizeFindings(raw?.violazioni, (c) => fieldText(p, c), guidelines, STANDARD.maxRilievi)
        : [],
      to_verify,
      weak_sources,
    };
  } catch (e) {
    const err = e instanceof MistralError ? e : new MistralError("Errore imprevisto.", String(e));
    console.error("[revisione-assistita]", err.message, err.detail);
    return { ...base, model: mistralReviewModel(), status: "error", error: `${err.message} ${err.detail}`.slice(0, 1000) };
  }
}
