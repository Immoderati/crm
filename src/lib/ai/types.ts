// Tipi del primo filtro IA (usati sia dal server sia dall'interfaccia).

export type AiField = "titolo" | "sommario" | "testo";
export type AiSuggestionKind = "ortografia" | "grammatica" | "punteggiatura" | "stile";

export type AiSuggestion = {
  id: string;
  campo: AiField;
  tipo: AiSuggestionKind;
  gravita: "errore" | "consiglio";
  originale: string;
  proposta: string;
  motivo: string;
  posizione: number; // indice del primo carattere nel campo, quando l'IA ha controllato
  contesto: string; // il pezzo di frase intorno, per ritrovarlo
};

export type AiSourceGap = {
  id: string;
  campo: AiField;
  frase: string;
  motivo: string;
  gravita: "bloccante" | "consiglio";
  posizione: number;
};

export type AiDecision = "accepted" | "rejected" | "applied" | "not_found";

export type AiReason = { code: "long" | "short" | "errors" | "sources" | "unavailable"; text: string };

export type AiVerdict = "pass" | "fail" | "unavailable" | "error";

export type AiCheck = {
  id: number;
  post_id: number;
  created_at: string;
  content_hash: string;
  verdict: AiVerdict;
  model: string;
  summary: string;
  blocking_reasons: AiReason[];
  suggestions: AiSuggestion[];
  source_gaps: AiSourceGap[];
  decisions: Record<string, AiDecision>;
  error: string;
};

export const AI_CHECK_COLUMNS =
  "id, post_id, created_at, content_hash, verdict, model, summary, blocking_reasons, suggestions, source_gaps, decisions, error";

export const FIELD_LABELS: Record<AiField, string> = {
  titolo: "Titolo",
  sommario: "Sommario",
  testo: "Testo",
};

export const KIND_LABELS: Record<AiSuggestionKind, string> = {
  ortografia: "Ortografia",
  grammatica: "Grammatica",
  punteggiatura: "Punteggiatura",
  stile: "Stile",
};
