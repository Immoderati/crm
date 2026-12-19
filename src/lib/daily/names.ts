// Avvisi "Nome non trovato nelle fonti lette": il codice li segnala tutti
// (`validate.ts`), poi l'IA tiene solo quelli che il revisore deve davvero
// controllare. Nomi di Paesi, città, istituzioni e sigle correnti (Usa, Ue,
// Kiev, Bruxelles...) o scritti in modo diverso dalle fonti non servono.
// L'IA può solo togliere avvisi, mai aggiungerne. Puro: nessuna rete.

export const NAME_WARNING_PREFIX = "Nome non trovato nelle fonti lette: ";

export const NAMES_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["da_controllare"],
  properties: {
    da_controllare: {
      type: "array",
      description: "Solo i nomi, copiati identici dall'elenco, che il revisore deve verificare.",
      items: { type: "string" },
    },
  },
} as const;

export const REGOLE_NOMI = [
  "Ti do i nomi propri dell'articolo che il controllo automatico non ha trovato nel testo delle fonti.",
  "TOGLI (non metterli in \"da_controllare\") i nomi di Paesi, città, regioni, istituzioni, organizzazioni e sigle di uso corrente, e i nomi che le fonti scrivono in un'altra forma o lingua (per esempio Usa, Ue, Kiev, Bruxelles, Mosca, Nato).",
  "TIENI i nomi di persone, aziende, enti, luoghi poco noti, leggi o eventi che un revisore non può dare per scontati e che non si ritrovano nelle fonti, anche in altra forma: potrebbero essere sbagliati o inventati.",
  "Nel dubbio, tieni il nome.",
] as const;

export function nameWarnings(warnings: string[]): string[] {
  return warnings.filter((w) => w.startsWith(NAME_WARNING_PREFIX)).map((w) => w.slice(NAME_WARNING_PREFIX.length));
}

// Toglie i soli avvisi sui nomi che l'IA ha scartato. Risposta illeggibile = non si toglie niente.
export function filterNameWarnings(warnings: string[], raw: unknown): string[] {
  const list = (raw as { da_controllare?: unknown } | null)?.da_controllare;
  if (!Array.isArray(list)) return warnings;
  const keep = new Set(list.filter((n): n is string => typeof n === "string").map((n) => n.trim().toLowerCase()));
  return warnings.filter((w) => !w.startsWith(NAME_WARNING_PREFIX) || keep.has(w.slice(NAME_WARNING_PREFIX.length).trim().toLowerCase()));
}
