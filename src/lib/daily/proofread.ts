// Rilettura di lingua e refusi dell'articolo del giorno. L'IA propone
// correzioni puntuali (trova → sostituisci); il codice le applica solo se
// sono sicure: non toccano indirizzi, citazioni o numeri, e il testo da
// cambiare compare una volta sola. Puro: nessuna rete.

export type Fix = { trova: string; sostituisci: string; motivo?: string };
export type Article = { title: string; excerpt: string; content: string };

export const PROOFREAD_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["correzioni"],
  properties: {
    correzioni: {
      type: "array",
      description: "Correzioni puntuali. Vuoto se il testo è già corretto.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["trova", "sostituisci", "motivo"],
        properties: {
          trova: { type: "string", description: "Il pezzo di testo da correggere, copiato identico (poche parole, ma abbastanza da comparire una volta sola)." },
          sostituisci: { type: "string", description: "Il pezzo corretto." },
          motivo: { type: "string", description: "Perché, in poche parole." },
        },
      },
    },
  },
} as const;

export const REGOLE_RILETTURA = [
  "Correggi SOLO: parole inglesi o di altre lingue dove ci sono equivalenti italiani naturali (es. \"concluded\"), refusi, errori di ortografia, grammatica e punteggiatura, accordi sbagliati.",
  "Correggi anche modi di dire strani o sbagliati in italiano (calchi dall'inglese, espressioni usate fuori contesto, come \"getto la spugna\" per qualcosa che non è una resa) con una forma italiana corrente, senza cambiare il significato.",
  "NON cambiare fatti, numeri, nomi, citazioni, indirizzi, sottotitoli o il tono, e non riscrivere frasi corrette per gusto.",
  "Ogni correzione è un pezzo breve copiato identico dal testo (\"trova\") e la sua versione corretta (\"sostituisci\"). Se non c'è niente da correggere, restituisci una lista vuota.",
] as const;

const digits = (s: string) => (s.match(/\d+/g) ?? []).sort().join(",");

export function isSafeFix(f: Fix): boolean {
  const { trova, sostituisci } = f;
  if (!trova.trim() || !sostituisci.trim() || trova === sostituisci) return false;
  if (trova.length > 300 || sostituisci.length > 400) return false;
  if (/https?:|fonte:|[()[\]#]/i.test(trova) || /https?:|fonte:|[()[\]#]/i.test(sostituisci)) return false;
  return digits(trova) === digits(sostituisci);
}

const occurrences = (text: string, part: string) => (part ? text.split(part).length - 1 : 0);

export function applyFixes(article: Article, fixes: Fix[]): { article: Article; applied: Fix[] } {
  const out = { ...article };
  const applied: Fix[] = [];
  for (const f of fixes) {
    if (!isSafeFix(f)) continue;
    for (const field of ["content", "title", "excerpt"] as const) {
      if (occurrences(out[field], f.trova) === 1) {
        out[field] = out[field].replace(f.trova, () => f.sostituisci);
        applied.push(f);
        break;
      }
    }
  }
  return { article: out, applied };
}

export function parseFixes(raw: unknown): Fix[] {
  const list = (raw as { correzioni?: unknown } | null)?.correzioni;
  if (!Array.isArray(list)) return [];
  return list
    .filter((f): f is Record<string, unknown> => !!f && typeof f === "object")
    .map((f) => ({
      trova: typeof f.trova === "string" ? f.trova : "",
      sostituisci: typeof f.sostituisci === "string" ? f.sostituisci : "",
      motivo: typeof f.motivo === "string" ? f.motivo : undefined,
    }))
    .slice(0, 30);
}
