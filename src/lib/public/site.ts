// Impostazioni e utilità del sito pubblico (lettori senza account).

export const SITE_NAME = "Immoderati";
export const SITE_TAGLINE = "Notizie e analisi, sempre con le fonti.";

// Indirizzo pubblico del sito, usato per link condivisi, RSS, sitemap e anteprime
// social. Si può fissare con NEXT_PUBLIC_SITE_URL (es. quando arriva il dominio
// immoderati.it); altrimenti si usa il dominio di produzione di Vercel.
export function siteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}

// Link "puliti" (senza parametri di tracciamento) alle pagine pubbliche.
export const paths = {
  home: () => "/",
  post: (slug: string) => `/a/${encodeURIComponent(slug)}`,
  category: (slug: string) => `/categoria/${encodeURIComponent(slug)}`,
  tag: (slug: string) => `/tag/${encodeURIComponent(slug)}`,
  author: (slug: string) => `/autore/${encodeURIComponent(slug)}`,
  search: (q?: string) => (q ? `/cerca?q=${encodeURIComponent(q)}` : "/cerca"),
};

export const absolute = (path: string) => `${siteUrl()}${path}`;

export function formatPublicDate(value: string | null, withTime = false) {
  if (!value) return "";
  return new Date(value).toLocaleDateString("it-IT", {
    day: "numeric",
    month: "long",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    timeZone: "Europe/Rome",
  });
}

// Il testo degli articoli scritti qui è semplice (stile Markdown); quello
// importato da WordPress può essere HTML. Per sommari, tempi di lettura e
// ricerca serve il testo puro.
export function looksLikeHtml(text: string) {
  return /<\/?(p|div|br|a|strong|em|h[1-6]|ul|ol|li|blockquote|figure|img|span)\b/i.test(text);
}

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#039;": "'",
  "&#39;": "'",
  "&nbsp;": " ",
  "&rsquo;": "’",
  "&lsquo;": "‘",
  "&ldquo;": "“",
  "&rdquo;": "”",
  "&hellip;": "…",
  "&ndash;": "–",
  "&mdash;": "—",
};

export function decodeEntities(text: string) {
  return text
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&[a-z#0-9]+;/gi, (m) => ENTITIES[m.toLowerCase()] ?? m);
}

// HTML di WordPress -> testo semplice con paragrafi e link visibili, così lo
// mostriamo in modo sicuro (niente HTML grezzo nella pagina).
export function htmlToPlain(html: string) {
  return decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<(script|style|iframe)[\s\S]*?<\/\1>/gi, "")
      .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => {
        const text = String(label).replace(/<[^>]+>/g, "").trim();
        return text && text !== href ? `${text} (${href})` : href;
      })
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<li\b[^>]*>/gi, "\n- ")
      .replace(/<h([1-4])\b[^>]*>/gi, (_, n) => `\n\n${"#".repeat(Number(n))} `)
      .replace(/<\/(p|div|h[1-6]|ul|ol|blockquote|figure)>/gi, "\n\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function plainText(content: string) {
  const text = looksLikeHtml(content) ? htmlToPlain(content) : content;
  return text
    .replace(/^!\[[^\]\n]*\]\(\S+\)[ \t]*$/gm, "")
    .replace(/^-{3,}[ \t]*$/gm, "")
    .replace(/^>[ \t]?/gm, "")
    .replace(/^#{1,4}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/^\s*[-*•]\s+/gm, "")
    .trim();
}

// Circa 200 parole al minuto, almeno 1 minuto.
export function readingMinutes(content: string) {
  const words = plainText(content).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

export function summarize(excerpt: string, content: string, max = 220) {
  const base = plainText(excerpt?.trim() ? excerpt : content)
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (base.length <= max) return base;
  const cut = base.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 30)).trim()}…`;
}

export type Source = { url: string; host: string };

// Le fonti dell'articolo: tutti i link presenti nel testo, senza doppioni,
// nell'ordine in cui compaiono.
export function extractSources(content: string): Source[] {
  const text = looksLikeHtml(content) ? htmlToPlain(content) : content;
  const found = text.match(/https?:\/\/[^\s<>"()]+[^\s<>"().,;:!?»”’]/g) ?? [];
  const seen = new Set<string>();
  const out: Source[] = [];
  for (const url of found) {
    if (seen.has(url)) continue;
    seen.add(url);
    let host = url;
    try {
      host = new URL(url).hostname.replace(/^www\./, "");
    } catch {
      continue;
    }
    out.push({ url, host });
  }
  return out;
}
