import "server-only";

import type { createClient } from "@/lib/supabase/server";
import type { AiField, AiGuidelineFinding, Guidelines } from "./types";

type Db = Awaited<ReturnType<typeof createClient>>;

// La versione attiva della linea editoriale (l'ultima salvata), oppure null
// se non c'è o è vuota. Se la tabella non esiste ancora (migrazione non
// applicata) restituisce null: i controlli funzionano come prima.
export async function loadActiveGuidelines(supabase: Db): Promise<Guidelines | null> {
  const { data, error } = await supabase
    .from("editorial_guidelines")
    .select("id, content, created_at")
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data || !data.content?.trim()) return null;
  return data as Guidelines;
}

// Blocco del prompt con il documento. Va nel messaggio di sistema, prima
// dell'articolo: così è uguale a ogni controllo con la stessa versione e il
// servizio IA può riusarlo (cache del prompt), invece di rileggerlo da zero.
export function guidelinesPrompt(g: Guidelines) {
  return [
    g.id > 0
      ? `LINEA EDITORIALE DELLA REDAZIONE (versione n. ${g.id}), scritta dall'amministratore.`
      : "LINEA EDITORIALE DELLA REDAZIONE (testo di riserva, scritto dall'amministratore).",
    "Sono le regole che ogni articolo deve rispettare. Valgono solo le regole scritte qui: non inventarne altre.",
    "Se una regola dice che è obbligatoria (o usa parole come \"mai\", \"sempre\", \"vietato\", \"obbligatorio\"), un rilievo su quella regola ha gravita \"importante\"; altrimenti \"consiglio\".",
    "<linea_editoriale>",
    g.content.trim(),
    "</linea_editoriale>",
  ].join("\n");
}

export const GUIDELINE_RULES = [
  "Segnala solo violazioni chiare di una regola della linea editoriale. Nel dubbio non segnalare.",
  "In \"regola\" copia ESATTAMENTE, parola per parola, la frase della linea editoriale che non è rispettata (non riassumerla).",
  "In \"frase\" copia ESATTAMENTE il pezzo dell'articolo che non la rispetta. Se il problema riguarda l'articolo intero (es. struttura, lunghezza, tono generale), usa campo \"articolo\" e frase vuota.",
  "In \"spiegazione\" scrivi in poche parole perché non è rispettata; in \"proposta\" come sistemarla (oppure vuoto).",
] as const;

// Schema JSON di un rilievo (usato dal primo filtro e dalla revisione assistita).
export const GUIDELINE_FINDINGS_SCHEMA = {
  type: "array",
  items: {
    type: "object",
    additionalProperties: false,
    required: ["campo", "frase", "regola", "spiegazione", "proposta", "gravita"],
    properties: {
      campo: { type: "string", enum: ["titolo", "sommario", "testo", "articolo"] },
      frase: { type: "string", description: "Il pezzo dell'articolo, copiato esattamente (vuoto se riguarda l'articolo intero)." },
      regola: { type: "string", description: "La regola, copiata esattamente dalla linea editoriale." },
      spiegazione: { type: "string" },
      proposta: { type: "string" },
      gravita: { type: "string", enum: ["importante", "consiglio"] },
    },
  },
} as const;

// Per confrontare citazioni: minuscole, spazi e virgolette uniformi.
function plain(s: string) {
  return s
    .toLowerCase()
    .replace(/[“”«»"'’`*_#>]/g, "")
    .replace(/^[\s\-–—•\d.)]+/, "")
    .replace(/[\s.;:,!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

type FieldGetter = (campo: AiField) => string;

// Tiene i rilievi ben formati e controlla che la regola citata esista
// davvero nel documento (se no, regola_trovata = false: il revisore lo vede).
export function normalizeFindings(
  raw: unknown,
  text: FieldGetter,
  guidelines: Guidelines,
  max: number,
  prefix = "g",
): AiGuidelineFinding[] {
  const doc = plain(guidelines.content);
  const list = Array.isArray(raw) ? raw : [];
  const out: AiGuidelineFinding[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const campo = (["titolo", "sommario", "testo", "articolo"] as const).find((c) => c === r.campo);
    const regola = str(r.regola).trim();
    if (!campo || !regola) continue;
    let frase = str(r.frase).trim();
    const posizione = campo === "articolo" || !frase ? -1 : text(campo).indexOf(frase);
    if (campo === "articolo") frase = "";
    const key = `${campo}:${frase}:${plain(regola)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const quoted = plain(regola);
    out.push({
      id: "",
      campo,
      frase: frase.slice(0, 600),
      regola: regola.slice(0, 600),
      regola_trovata: quoted.length > 0 && doc.includes(quoted),
      spiegazione: str(r.spiegazione).slice(0, 400),
      proposta: str(r.proposta).slice(0, 400),
      gravita: r.gravita === "importante" ? "importante" : "consiglio",
      posizione,
    });
  }
  out.sort((a, b) => (a.gravita === b.gravita ? 0 : a.gravita === "importante" ? -1 : 1));
  const kept = out.slice(0, max);
  kept.forEach((f, i) => (f.id = `${prefix}${i + 1}`));
  return kept;
}
