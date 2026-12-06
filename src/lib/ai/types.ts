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

// Per le correzioni: accepted / rejected / applied / not_found.
// Per le fonti mancanti: source_added (l'autore ha incollato un link).
export type AiDecision = "accepted" | "rejected" | "applied" | "not_found" | "source_added";

// Link incollato dall'autore per una fonte mancante. L'IA non scrive mai fonti.
export type AiSourceLink = { url: string; label: string; added_at: string };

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
  // { "f1": { url, label, added_at } } — manca finché la migrazione non è applicata.
  source_links?: Record<string, AiSourceLink>;
  error: string;
};

// "*" e non l'elenco delle colonne: così la pagina funziona anche prima che
// la migrazione della colonna source_links arrivi sul database.
export const AI_CHECK_COLUMNS = "*";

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
