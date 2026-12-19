// Pulizia dei link e delle citazioni dell'articolo del giorno. Puro: nessuna rete.

// Parametri che servono solo a tracciare da dove arriva il lettore: non
// cambiano la pagina, quindi si tolgono. Tutto il resto dell'indirizzo resta.
const TRACKING_PREFIXES = ["utm_", "at_", "mc_", "pk_", "hsa_", "ga_"];
const TRACKING_NAMES = new Set([
  "fbclid", "gclid", "dclid", "msclkid", "igshid", "twclid", "yclid", "ocid", "cmpid", "cmp", "xtor", "ito",
  "smid", "smtyp", "referringsource", "sref", "taid", "ref_src",
]);

export function stripTracking(url: string): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  if (!/^https?:$/.test(u.protocol)) return url;
  for (const k of [...u.searchParams.keys()]) {
    const key = k.toLowerCase();
    if (TRACKING_NAMES.has(key) || TRACKING_PREFIXES.some((p) => key.startsWith(p))) u.searchParams.delete(k);
  }
  return u.toString().replace(/\?$/, "");
}

const CITATION_RE = /\s*\(fonte:[^)]*\)/gi;
const URL_IN_TEXT_RE = /https?:\/\/[^\s)\]>"']+/gi;

// Pulisce ogni indirizzo scritto nel testo (le virgole e i punti finali
// non fanno parte dell'indirizzo).
export function stripTrackingInText(text: string): string {
  return text.replace(URL_IN_TEXT_RE, (m) => {
    const tail = /[.,;:!?]+$/.exec(m)?.[0] ?? "";
    return stripTracking(tail ? m.slice(0, -tail.length) : m) + tail;
  });
}

const normCitation = (c: string) => c.replace(/\s+/g, " ").replace(/\/+(?=[\s)])/g, "").trim().toLowerCase();

// Se in un paragrafo la stessa citazione "(fonte: Testata, indirizzo)" si
// ripete, la si scrive una volta sola, in fondo al paragrafo. I paragrafi
// senza ripetizioni non si toccano.
export function dedupeCitations(content: string): string {
  return content
    .split(/\n{2,}/)
    .map((par) => {
      if (/^\s*#/.test(par)) return par;
      const found = [...par.matchAll(CITATION_RE)].map((m) => m[0].trim());
      const keys = found.map(normCitation);
      if (new Set(keys).size === keys.length) return par;
      const seen = new Set<string>();
      const distinct = found.filter((_, i) => (seen.has(keys[i]) ? false : (seen.add(keys[i]), true)));
      const body = par.replace(CITATION_RE, "").replace(/[ \t]+([.,;:!?])/g, "$1").trim();
      return `${body} ${distinct.join(" ")}`;
    })
    .join("\n\n");
}

export function cleanArticleText(content: string): string {
  return dedupeCitations(stripTrackingInText(content));
}
