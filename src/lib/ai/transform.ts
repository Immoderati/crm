import "server-only";

import type { PostText } from "./check";
import { guidelinesPrompt } from "./guidelines";
import { MistralError, mistralConfigured, mistralJson, mistralTransformModel, type UsageMeter } from "./mistral";
import { REGOLE_TRASFORMA, STANDARD } from "./standards";
import { countWords, findPlaceholders, newFacts, type NewFact, type Placeholder } from "./transform-text";
import type { Guidelines } from "./types";

// ============================================================================
// TRASFORMA IN ARTICOLO (modalità appunti)
// L'autore ha dettato o scritto ragionamenti sparsi e chiede, lui, di farne
// una bozza di articolo. Separato dal primo filtro (che non riscrive mai):
// qui l'IA riordina e riscrive, ma usa SOLO il materiale dell'autore. Dove
// mancano dati o fonti lascia un segno "[...]" che l'autore deve sistemare
// prima di mandare in revisione. Il risultato è solo una proposta: il testo
// cambia quando l'autore sceglie "Usa questa bozza".
// ============================================================================

export type TransformLength = "breve" | "normale" | "completo";
export const TRANSFORM_LENGTHS: TransformLength[] = ["breve", "normale", "completo"];

export type TransformOptions = {
  length: TransformLength;
  // Proporre titolo e sommario se l'autore non li ha scritti.
  headings: boolean;
  // Indicazione libera dell'autore (es. "parti dai commercianti").
  note: string;
};

export type TransformStatus = "ok" | "unavailable" | "error" | "short" | "long";

export type TransformResult = {
  status: TransformStatus;
  model: string;
  draft: PostText;
  placeholders: Placeholder[];
  done: string[];
  unused: string[];
  new_facts: NewFact[];
  error: string;
};

const LENGTH_RULE: Record<TransformLength, string> = {
  breve: "Lunghezza: breve, solo l'essenziale (circa la metà degli appunti o meno).",
  normale: "Lunghezza: quanto il materiale. Non allungare e non tagliare idee.",
  completo: "Lunghezza: più completo, sviluppa ogni idea degli appunti, ma SENZA aggiungere fatti: solo spiegazioni e collegamenti tra quello che l'autore ha detto.",
};

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["titolo", "sommario", "paragrafi", "fatto", "non_usato"],
  properties: {
    titolo: { type: "string", description: "Titolo chiaro e diretto, senza fatti nuovi." },
    sommario: { type: "string", description: "Una o due frasi che riassumono l'articolo." },
    paragrafi: {
      type: "array",
      items: { type: "string" },
      description: "I paragrafi dell'articolo, in ordine. Con i segni [da verificare: ...], [manca un dato: ...], [fonte da aggiungere: ...] dove servono.",
    },
    fatto: {
      type: "array",
      items: { type: "string" },
      description: "Cosa hai fatto, in frasi brevi per l'autore (es. \"Messo in ordine: fatto, residenti, commercianti\").",
    },
    non_usato: {
      type: "array",
      items: { type: "string" },
      description: "Le idee degli appunti che non hai usato, in poche parole.",
    },
  },
} as const;

function systemPrompt(guidelines: Guidelines | null) {
  return [
    "Sei un redattore di Immoderati, una testata giornalistica italiana.",
    "Un autore ti dà i suoi appunti: ragionamenti detti a voce o scritti di getto. Li trasformi in una prima bozza di articolo, che l'autore poi controlla e completa. Non pubblichi niente.",
    "",
    "REGOLE",
    ...REGOLE_TRASFORMA.map((r) => `- ${r}`),
    "",
    "I segni da usare sono esattamente questi tre, tra parentesi quadre: [da verificare: ...], [manca un dato: ...], [fonte da aggiungere: ...]. Non usare parentesi quadre per altro.",
    "Scrivi in italiano corretto e semplice.",
    ...(guidelines
      ? ["", "Rispetta anche la linea editoriale qui sotto (solo per stile e tono: non aggiunge fatti).", "", guidelinesPrompt(guidelines)]
      : []),
  ].join("\n");
}

function userPrompt(p: PostText, o: TransformOptions) {
  const parts = [
    "Trasforma questi appunti in un articolo.",
    LENGTH_RULE[o.length],
    o.headings && !p.title.trim() ? "Proponi un titolo." : "Il titolo lo tiene l'autore: in \"titolo\" restituisci stringa vuota.",
    o.headings && !p.excerpt.trim() ? "Proponi un sommario." : "Il sommario lo tiene l'autore: in \"sommario\" restituisci stringa vuota.",
  ];
  if (o.note.trim()) {
    parts.push("", `Indicazione dell'autore (vale per ordine e taglio, non aggiunge fatti): ${o.note.trim().slice(0, 1000)}`);
  }
  parts.push(
    "",
    `<titolo_autore>\n${p.title}\n</titolo_autore>`,
    `<sommario_autore>\n${p.excerpt}\n</sommario_autore>`,
    `<appunti>\n${p.content}\n</appunti>`,
  );
  return parts.join("\n");
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const strings = (v: unknown, max: number, len = 300) =>
  (Array.isArray(v) ? v : [])
    .map(str)
    .filter(Boolean)
    .slice(0, max)
    .map((s) => s.slice(0, len));

function empty(p: PostText, status: TransformStatus, error = ""): TransformResult {
  return { status, model: "", draft: p, placeholders: [], done: [], unused: [], new_facts: [], error };
}

// I casi decisi senza IA (e senza consumo). null = serve l'IA.
export function transformPrecheck(p: PostText): TransformResult | null {
  if (!mistralConfigured()) return empty(p, "unavailable", "MISTRAL_API_KEY mancante");
  const length = p.title.length + p.excerpt.length + p.content.length;
  if (length > STANDARD.maxCaratteri) return empty(p, "long");
  if (countWords(p.content) < STANDARD.trasformaMinParole) return empty(p, "short");
  return null;
}

// Mette insieme la bozza dalla risposta dell'IA e fa i controlli del codice
// (segni da completare, numeri e nomi nuovi). Esportata per i test.
export function buildDraft(p: PostText, raw: unknown, o: TransformOptions) {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const paragraphs = strings(obj.paragrafi, 200, 20_000);
  const content = paragraphs.join("\n\n");
  const title = p.title.trim() || (o.headings ? str(obj.titolo).slice(0, 300) : "");
  const excerpt = p.excerpt.trim() || (o.headings ? str(obj.sommario).slice(0, 1000) : "");
  const draft: PostText = { title, excerpt, content };
  const all = `${title}\n${excerpt}\n${content}`;
  const notes = `${p.title}\n${p.excerpt}\n${p.content}`;
  return {
    draft,
    placeholders: findPlaceholders(all).slice(0, STANDARD.trasformaMaxSegni),
    done: strings(obj.fatto, 10),
    unused: strings(obj.non_usato, 10),
    new_facts: newFacts(notes, all, STANDARD.trasformaMaxSegni),
  };
}

// Un modello grande su appunti lunghi può metterci più di un minuto. La
// pagina /articoli/[id]/trasforma ha maxDuration = 300 (massimo di Vercel
// Hobby con Fluid compute): si lascia margine per salvare il risultato.
export const TRANSFORM_TIMEOUT_MS = 240_000;

// Esegue la trasformazione. Non lancia mai errori.
export async function runTransform(
  p: PostText,
  o: TransformOptions,
  guidelines: Guidelines | null,
  meter?: UsageMeter,
): Promise<TransformResult> {
  const early = transformPrecheck(p);
  if (early) return early;
  const model = mistralTransformModel();
  try {
    const raw = await mistralJson(
      [
        { role: "system", content: systemPrompt(guidelines) },
        { role: "user", content: userPrompt(p, o) },
      ],
      "trasforma_in_articolo",
      SCHEMA as unknown as Record<string, unknown>,
      { onUsage: meter, model, temperature: 0.3, maxTokens: 12_000, timeoutMs: TRANSFORM_TIMEOUT_MS },
    );
    const built = buildDraft(p, raw, o);
    if (!built.draft.content) {
      return { ...empty(p, "error", "Il servizio IA ha dato una bozza vuota."), model };
    }
    return { status: "ok", model, error: "", ...built };
  } catch (e) {
    const err = e instanceof MistralError ? e : new MistralError("Errore imprevisto.", String(e));
    console.error("[trasforma]", err.message, err.detail);
    return { ...empty(p, "error", `${err.message} ${err.detail}`.slice(0, 1000)), model };
  }
}
