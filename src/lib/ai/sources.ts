// Fonti deboli: schema, regole e pulizia della risposta dell'IA, uguali per
// il primo filtro (autore) e per la revisione assistita (revisore).
// Ogni fonte debole deve avere il MOTIVO scritto: perché è poco affidabile.

import type { AiField, AiWeakSource, WeakSourceKind } from "./types";

const FIELDS = ["titolo", "sommario", "testo"] as const;

export const WEAK_KINDS = [
  "vaga",
  "social",
  "blog",
  "di_parte",
  "seconda_mano",
  "datata",
  "non_pertinente",
  "altro",
] as const satisfies readonly WeakSourceKind[];

export const WEAK_SOURCES_SCHEMA = {
  type: "array",
  items: {
    type: "object",
    additionalProperties: false,
    required: ["campo", "frase", "fonte", "tipo", "motivo"],
    properties: {
      campo: { type: "string", enum: [...FIELDS] },
      frase: { type: "string", description: "L'affermazione, copiata esattamente dal testo." },
      fonte: { type: "string", description: "La fonte citata nel testo (link o nome), copiata dal testo." },
      tipo: { type: "string", enum: [...WEAK_KINDS] },
      motivo: {
        type: "string",
        description:
          "PERCHÉ la fonte è debole, in una o due frasi concrete e specifiche per questo caso, e che fonte più solida servirebbe (senza inventarla).",
      },
    },
  },
} as const;

export const WEAK_SOURCE_RULES = [
  "Una fonte è debole quando c'è, ma è poco solida per quello che deve dimostrare. Tipi: \"vaga\" (anonima o generica: \"si dice\", \"secondo alcuni\", \"fonti vicine\"), \"social\" (un post o un video sui social), \"blog\" (blog personale o sito senza redazione riconoscibile), \"di_parte\" (la fonte è parte in causa del fatto che riporta), \"seconda_mano\" (riprende un'altra fonte invece di quella originale), \"datata\" (vecchia per un dato che cambia), \"non_pertinente\" (non sembra parlare di quella affermazione), \"altro\".",
  "Per ogni fonte debole scrivi SEMPRE in \"motivo\" il perché, in modo concreto per questo caso (non frasi generiche), e che tipo di fonte più solida servirebbe (es. \"il comunicato ufficiale del ministero\", \"i dati Istat originali\"), senza inventare nomi di documenti o link.",
  "Non puoi aprire i link: giudica solo dal testo e dall'indirizzo. Non dire mai che una fonte è falsa.",
  "Non segnalare come deboli le fonti ufficiali, le agenzie di stampa, i giornali riconosciuti o i documenti originali, se sono pertinenti.",
] as const;

export const WEAK_KIND_LABELS: Record<WeakSourceKind, string> = {
  vaga: "Vaga o anonima",
  social: "Social network",
  blog: "Blog o sito personale",
  di_parte: "Di parte",
  seconda_mano: "Di seconda mano",
  datata: "Datata",
  non_pertinente: "Non pertinente",
  altro: "Altro",
};

export const MISSING_REASON = "L'IA non ha spiegato il motivo: controlla tu questa fonte.";

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

// Tiene solo le voci ben formate e garantisce che ognuna abbia un motivo.
export function normalizeWeakSources(raw: unknown, max: number): AiWeakSource[] {
  const out: AiWeakSource[] = [];
  for (const r of Array.isArray(raw) ? raw : []) {
    if (!r || typeof r !== "object") continue;
    const x = r as Record<string, unknown>;
    const campo = FIELDS.find((f) => f === x.campo) as AiField | undefined;
    const frase = str(x.frase);
    if (!campo || !frase) continue;
    const motivo = str(x.motivo);
    out.push({
      id: "",
      campo,
      frase: frase.slice(0, 600),
      fonte: str(x.fonte).slice(0, 300),
      tipo: (WEAK_KINDS as readonly string[]).includes(str(x.tipo)) ? (str(x.tipo) as WeakSourceKind) : "altro",
      // Un motivo di poche lettere non spiega niente.
      motivo: motivo.length >= 10 ? motivo.slice(0, 500) : MISSING_REASON,
    });
  }
  out.splice(max);
  out.forEach((w, i) => (w.id = `w${i + 1}`));
  return out;
}
