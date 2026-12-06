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

export type AiReason = {
  code: "long" | "short" | "errors" | "sources" | "guidelines" | "unavailable" | "limit";
  text: string;
};

// Rilievo sulla linea editoriale: una regola del documento che l'articolo
// non rispetta. "regola" è la frase citata dal documento; regola_trovata dice
// se la citazione si ritrova davvero nel documento (altrimenti va verificata).
export type AiGuidelineFinding = {
  id: string;
  campo: AiField | "articolo"; // "articolo" = riguarda l'articolo intero
  frase: string; // pezzo dell'articolo (può essere vuoto)
  regola: string;
  regola_trovata: boolean;
  spiegazione: string;
  proposta: string;
  gravita: "importante" | "consiglio";
  posizione: number;
};

// Punto da verificare (revisione assistita): un fatto che il revisore
// dovrebbe controllare prima di pubblicare.
export type AiToVerify = { id: string; campo: AiField; frase: string; motivo: string };

// Fonte debole (primo filtro e revisione assistita): c'è una fonte, ma è
// poco solida. "motivo" spiega sempre perché (src/lib/ai/sources.ts).
export type WeakSourceKind =
  | "vaga"
  | "social"
  | "blog"
  | "di_parte"
  | "seconda_mano"
  | "datata"
  | "non_pertinente"
  | "altro";

export type AiWeakSource = {
  id: string;
  campo: AiField;
  frase: string;
  fonte: string;
  tipo?: WeakSourceKind; // manca nei report salvati prima di questa versione
  motivo: string;
};

export type AiReviewStatus = "ok" | "unavailable" | "error";

export type AiReview = {
  id: number;
  post_id: number;
  created_by: string | null;
  created_at: string;
  content_hash: string;
  guidelines_version_id: number | null;
  status: AiReviewStatus;
  model: string;
  summary: string;
  violations: AiGuidelineFinding[];
  to_verify: AiToVerify[];
  weak_sources: AiWeakSource[];
  error: string;
};

// Versione della linea editoriale.
export type Guidelines = { id: number; content: string; created_at: string };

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
  // Linea editoriale usata (mancano finché la migrazione non è applicata).
  guidelines_version_id?: number | null;
  guideline_findings?: AiGuidelineFinding[];
  // Fonti deboli trovate dal primo filtro (solo avvisi). Mancano nei
  // controlli salvati prima della migrazione 20261206230000.
  weak_sources?: AiWeakSource[];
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
