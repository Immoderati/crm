// Lettura di feed RSS/Atom e del feed dei trend di Google, senza librerie e
// senza rete: qui c'è solo l'analisi del testo XML (puro, si prova con i test).

export type RawItem = {
  title: string;
  link: string;
  summary: string;
  publishedAt: number | null;
  // Solo Google Trends: visite indicative ("200+", "1000+").
  traffic: string;
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodeEntities(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

// Da un pezzo di XML/HTML a testo semplice: toglie CDATA, tag ed entità.
export function plainText(s: string) {
  const noCdata = s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  const decoded = decodeEntities(noCdata);
  // Il contenuto dei feed è spesso HTML scritto come testo: si toglie anche quello.
  const stripped = decoded
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(stripped).replace(/\s+/g, " ").trim();
}

function tag(block: string, names: string[]): string {
  for (const n of names) {
    const m = block.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, "i"));
    if (m) return m[1];
  }
  return "";
}

function linkOf(block: string): string {
  // Atom: <link rel="alternate" href="..."/>. RSS: <link>...</link>.
  const atom = [...block.matchAll(/<link\b([^>]*?)\/?>/gi)]
    .map((m) => m[1])
    .filter((attrs) => /href=/i.test(attrs))
    .map((attrs) => ({
      href: attrs.match(/href=["']([^"']+)["']/i)?.[1] ?? "",
      rel: attrs.match(/rel=["']([^"']+)["']/i)?.[1] ?? "alternate",
    }))
    .find((l) => l.rel === "alternate" && l.href);
  if (atom) return decodeEntities(atom.href).trim();
  const rss = plainText(tag(block, ["link"]));
  if (rss) return rss;
  return plainText(tag(block, ["guid"]));
}

function dateOf(block: string): number | null {
  const raw = plainText(tag(block, ["pubDate", "published", "updated", "dc:date"]));
  const t = raw ? Date.parse(raw) : NaN;
  return Number.isFinite(t) ? t : null;
}

export function parseFeed(xml: string): RawItem[] {
  const blocks = [...xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => m[2]);
  const out: RawItem[] = [];
  for (const b of blocks) {
    const title = plainText(tag(b, ["title"]));
    const link = linkOf(b);
    if (!title || !/^https?:\/\//i.test(link)) continue;
    out.push({
      title: title.slice(0, 300),
      link,
      summary: plainText(tag(b, ["description", "summary", "content:encoded", "content"])).slice(0, 600),
      publishedAt: dateOf(b),
      traffic: plainText(tag(b, ["ht:approx_traffic"])).slice(0, 20),
    });
  }
  return out;
}

export type Trend = { title: string; traffic: string };

// I trend non hanno un link utile: contano titolo e visite.
export function parseTrends(xml: string): Trend[] {
  return [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)]
    .map((m) => ({
      title: plainText(tag(m[1], ["title"])).slice(0, 120),
      traffic: plainText(tag(m[1], ["ht:approx_traffic"])).slice(0, 20),
    }))
    .filter((t) => t.title)
    .slice(0, 25);
}

// Dal testo di una pagina articolo ai soli paragrafi (testo semplice).
export function articleParagraphs(html: string, maxChars: number) {
  const body = html.match(/<article\b[\s\S]*?<\/article>/i)?.[0] ?? html;
  const paras = [...body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) => plainText(m[1]))
    .filter((p) => p.length >= 60);
  let out = "";
  for (const p of paras) {
    if (out.length + p.length > maxChars) break;
    out += (out ? "\n\n" : "") + p;
  }
  return out;
}
