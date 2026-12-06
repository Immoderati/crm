// Elenco delle fonti (tabella source_domains): domini bloccati o da segnalare,
// con il motivo scritto dall'amministratore. Regola semplice, senza IA.
// Le stesse regole sono nel database (private.text_hosts,
// private.post_listed_sources in 20261206230000_source_reliability.sql):
// se cambi qui, cambia anche là.

export type SourceLevel = "blocca" | "segnala";

export type SourceDomain = { domain: string; level: SourceLevel; reason: string };

export type ListedHit = SourceDomain & { urls: string[] };

export const LEVEL_LABELS: Record<SourceLevel, string> = {
  blocca: "Bloccata",
  segnala: "Da segnalare",
};

// Minuscolo, senza utente, porta, punto finale e "www.".
export function normalizeHost(raw: string) {
  return raw
    .toLowerCase()
    .replace(/^.*@/, "")
    .replace(/:[0-9]*$/, "")
    .replace(/\.+$/, "")
    .replace(/^www\./, "");
}

const URL_RE = /https?:\/\/([^/\s"'<>()\\?#]+)[^\s"'<>()]*/gi;

// I link http/https di un testo, con il loro dominio (anche nell'HTML di
// WordPress: si guarda il testo grezzo, come fa il database).
export function textLinks(text: string): { url: string; host: string }[] {
  const out: { url: string; host: string }[] = [];
  for (const m of (text ?? "").matchAll(URL_RE)) {
    const host = normalizeHost(m[1]);
    if (!host) continue;
    // Toglie la punteggiatura finale della frase ("... istat.it/dati.").
    const url = m[0].replace(/[.,;:!?»”’]+$/, "");
    out.push({ url, host });
  }
  return out;
}

export function hostMatches(host: string, domain: string) {
  return host === domain || host.endsWith(`.${domain}`);
}

// Le fonti in elenco citate in sommario e testo, con i link che le citano.
// Prima le bloccate, poi quelle da segnalare.
export function findListed(post: { excerpt: string; content: string }, list: SourceDomain[]): ListedHit[] {
  const links = textLinks(`${post.excerpt ?? ""}\n${post.content ?? ""}`);
  const hits: ListedHit[] = [];
  for (const d of list) {
    const urls = [...new Set(links.filter((l) => hostMatches(l.host, d.domain)).map((l) => l.url))];
    if (urls.length) hits.push({ ...d, urls });
  }
  return hits.sort((a, b) => (a.level === b.level ? a.domain.localeCompare(b.domain) : a.level === "blocca" ? -1 : 1));
}

// Il dominio scritto dall'amministratore: accetta anche un link intero
// ("https://www.esempio.it/pagina" diventa "esempio.it").
export function cleanDomain(raw: string): { domain: string } | { error: string } {
  let v = raw.trim();
  if (!v) return { error: "Scrivi il dominio della fonte, per esempio esempio.it." };
  if (/\s/.test(v)) return { error: "Il dominio non può contenere spazi." };
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) v = `https://${v.replace(/^\/+/, "")}`;
  let host: string;
  try {
    host = new URL(v).hostname; // trasforma anche i nomi con accenti (punycode)
  } catch {
    return { error: "Non sembra un dominio. Scrivilo così: esempio.it" };
  }
  const domain = normalizeHost(host);
  if (domain.length > 253 || !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(domain)) {
    return { error: "Non sembra un dominio. Scrivilo così: esempio.it" };
  }
  return { domain };
}
