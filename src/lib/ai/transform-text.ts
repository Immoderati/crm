// "Trasforma in articolo": controlli sul testo che NON usano l'IA.
//   - i segni da completare che la bozza lascia nel testo;
//   - i numeri e i nomi della bozza che non c'erano negli appunti (la difesa
//     principale contro i fatti inventati: lo controlla il codice, non l'IA).
// Puro, senza rete: si usa sia dal server sia dalle pagine.

export type PlaceholderKind = "da verificare" | "manca un dato" | "fonte da aggiungere";
export type Placeholder = { tipo: PlaceholderKind; testo: string };
export type NewFact = { tipo: "numero" | "nome"; testo: string };

// Stessa regola di private.has_transform_placeholders nel database
// (migrazione 20261208180000_notes_to_article.sql).
export const PLACEHOLDER_RE = /\[(da verificare|manca un dato|fonte da aggiungere)[^\]]*\]/gi;

export function findPlaceholders(text: string): Placeholder[] {
  return [...text.matchAll(PLACEHOLDER_RE)].map((m) => ({
    tipo: m[1].toLowerCase() as PlaceholderKind,
    testo: m[0],
  }));
}

export function hasPlaceholders(text: string) {
  return new RegExp(PLACEHOLDER_RE.source, "i").test(text);
}

// Toglie accenti e maiuscole: "Città" e "citta" sono la stessa parola.
function fold(s: string) {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

// Numeri da 0 a 100 scritti in lettere (la dettatura a volte li scrive così):
// "venti per cento" negli appunti copre "20 per cento" nella bozza.
const UNITS = ["zero", "uno", "due", "tre", "quattro", "cinque", "sei", "sette", "otto", "nove",
  "dieci", "undici", "dodici", "tredici", "quattordici", "quindici", "sedici", "diciassette", "diciotto", "diciannove"];
const TENS = ["", "", "venti", "trenta", "quaranta", "cinquanta", "sessanta", "settanta", "ottanta", "novanta"];

const NUMBER_WORDS: Map<string, string> = (() => {
  const m = new Map<string, string>();
  UNITS.forEach((w, i) => m.set(w, String(i)));
  m.set("un", "1");
  m.set("una", "1");
  for (let t = 2; t <= 9; t++) {
    m.set(TENS[t], String(t * 10));
    for (let u = 1; u <= 9; u++) {
      const unit = UNITS[u];
      const tens = unit === "uno" || unit === "otto" ? TENS[t].slice(0, -1) : TENS[t];
      m.set(tens + unit, String(t * 10 + u));
    }
  }
  m.set("cento", "100");
  m.set("mille", "1000");
  m.set("mezzo", "0,5");
  return m;
})();

// "1.200" e "1200" sono lo stesso numero; "20%" vale "20".
function normNumber(s: string) {
  return s.replace(/(\d)[.\s](?=\d{3}\b)/g, "$1").replace(/^0+(?=\d)/, "");
}

function numbersIn(text: string) {
  const out = new Set<string>();
  for (const m of text.matchAll(/\d+(?:[.\s]\d{3})*(?:,\d+)?/g)) out.add(normNumber(m[0]));
  for (const w of fold(text).match(/\p{L}+/gu) ?? []) {
    const n = NUMBER_WORDS.get(w);
    if (n) out.add(n);
  }
  return out;
}

// Parole con la maiuscola che non sono a inizio frase: nomi di persone,
// luoghi, enti. Approssimato, ma basta per segnalare all'autore.
function namesIn(text: string) {
  const out: string[] = [];
  const re = /(^|[.!?:…"«»\n]\s*|\s)(\p{Lu}[\p{L}'’-]+)/gu;
  for (const m of text.matchAll(re)) {
    // Inizio del testo, dopo un punto o a capo: maiuscola normale, non un nome.
    if (m[1] === "" || /[.!?:…"«»\n]/.test(m[1])) continue;
    out.push(m[2].replace(/['’]$/, ""));
  }
  return out;
}

// Numeri e nomi che compaiono nella bozza ma non negli appunti. I segni da
// completare non contano (sono già segnati).
export function newFacts(notes: string, draft: string, max = 20): NewFact[] {
  const clean = draft.replace(PLACEHOLDER_RE, " ");
  const known = numbersIn(notes);
  const notesWords = new Set(fold(notes).match(/\p{L}+/gu) ?? []);
  const facts: NewFact[] = [];
  const seen = new Set<string>();

  for (const m of clean.matchAll(/\d+(?:[.\s]\d{3})*(?:,\d+)?/g)) {
    const n = normNumber(m[0]);
    if (known.has(n) || seen.has(`n:${n}`)) continue;
    seen.add(`n:${n}`);
    facts.push({ tipo: "numero", testo: m[0] });
  }
  for (const name of namesIn(clean)) {
    const parts = fold(name).match(/\p{L}+/gu) ?? [];
    if (!parts.length || parts.every((p) => notesWords.has(p)) || seen.has(`p:${fold(name)}`)) continue;
    seen.add(`p:${fold(name)}`);
    facts.push({ tipo: "nome", testo: name });
  }
  return facts.slice(0, max);
}

export function countWords(s: string) {
  return (s.match(/[\p{L}\p{N}'’]+/gu) ?? []).length;
}
