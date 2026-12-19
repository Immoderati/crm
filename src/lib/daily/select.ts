import { DAILY, FEEDS, type FeedConfig } from "./config";
import type { RawItem } from "./feeds";
import { stripTracking } from "./links";

// Dalle notizie lette dai feed a quelle da mandare all'IA. Puro: nessuna rete.

export type Item = {
  id: number;
  source: string;
  paywalled: boolean;
  title: string;
  link: string;
  summary: string;
  publishedAt: number | null;
};

export function hostOf(url: string) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function hostAllowed(host: string, hosts: readonly string[]) {
  return !!host && hosts.some((h) => host === h || host.endsWith(`.${h}`));
}

const norm = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Unisce le notizie di tutti i feed: tiene solo quelle recenti, dei domini
// della testata, non bloccate dall'elenco fonti, senza doppioni.
export function collectItems(
  fetched: { feed: FeedConfig; items: RawItem[] }[],
  now: number,
  blocked: (host: string) => boolean = () => false,
): Item[] {
  const seenLinks = new Set<string>();
  const seenTitles = new Set<string>();
  const out: Item[] = [];
  const maxAge = DAILY.maxEtaOre * 3_600_000;
  for (const { feed, items } of fetched) {
    for (const it of items) {
      const host = hostOf(it.link);
      if (!hostAllowed(host, feed.hosts) || blocked(host)) continue;
      // Senza data non si sa se è di oggi: si scarta.
      if (it.publishedAt === null || now - it.publishedAt > maxAge || it.publishedAt - now > 3_600_000) continue;
      const key = it.link.replace(/[?#].*$/, "").replace(/\/+$/, "");
      const title = norm(it.title);
      if (seenLinks.has(key) || seenTitles.has(title)) continue;
      seenLinks.add(key);
      seenTitles.add(title);
      out.push({
        id: 0,
        source: feed.name,
        paywalled: !!feed.paywalled,
        title: it.title,
        link: stripTracking(it.link),
        summary: it.summary,
        publishedAt: it.publishedAt,
      });
    }
  }
  // Prima le più recenti; poi si numerano: l'IA risponde con questi numeri.
  out.sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0));
  return out.slice(0, DAILY.maxNotizieScelta).map((it, i) => ({ ...it, id: i + 1 }));
}

export function sourceNames() {
  return [...new Set(FEEDS.map((f) => f.name))];
}

// Controlla la scelta dell'IA: numeri esistenti, senza ripetizioni, e almeno
// due testate diverse. Restituisce le notizie scelte o il motivo del rifiuto.
export function checkPick(items: Item[], ids: unknown): { ok: true; picked: Item[] } | { ok: false; error: string } {
  const list = Array.isArray(ids) ? ids : [];
  const byId = new Map(items.map((i) => [i.id, i]));
  const picked: Item[] = [];
  for (const raw of list) {
    const it = typeof raw === "number" ? byId.get(raw) : undefined;
    if (it && !picked.includes(it)) picked.push(it);
  }
  const outlets = new Set(picked.map((p) => p.source.replace(/\s+(Mondo|Politica|Economia|Ambiente)$/i, "")));
  if (outlets.size < DAILY.minTestate) {
    return { ok: false, error: `Il tema scelto non è coperto da almeno ${DAILY.minTestate} testate diverse.` };
  }
  return { ok: true, picked: picked.slice(0, DAILY.maxNotizieScrittura) };
}
