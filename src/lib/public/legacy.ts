// Vecchi indirizzi di immoderati.it (WordPress) -> nuovi indirizzi.
// Il proxy (src/lib/supabase/proxy.ts) chiama queste funzioni PRIMA del
// controllo di accesso, così un vecchio link non finisce mai su /login.
// Funzioni pure, provate in tests/unit/legacy.test.ts.
//
// Due livelli:
// 1. legacyRedirect: regole fisse per i permalink tipici di WordPress
//    (date, ?p=123, /category/, /author/, /page/2, feed) + la mappa LEGACY_MAP
//    per i casi singoli. Nessuna lettura dal database.
// 2. legacySlugCandidate: un percorso che il sito non conosce (es. /titolo-articolo/,
//    permalink "nome articolo" di WordPress) va a /vecchi-link/<slug>, che cerca
//    l'articolo per slug e reindirizza, oppure risponde 404 vero.
//
// La struttura dei permalink del vecchio sito non è ancora nota: quando arriva
// il dump, controllare l'opzione "permalink_structure" e aggiungere qui ciò che manca.

// Casi singoli: vecchio percorso (senza barra finale, minuscolo) -> nuovo.
// Esempio: "/chi-siamo": "/". Da riempire dopo l'import dell'archivio.
export const LEGACY_MAP: Record<string, string> = {};

// Primi segmenti dei percorsi che il sito serve davvero (cartelle di src/app,
// comprese quelle del gruppo (sito), e file speciali). Un test controlla che
// l'elenco corrisponda alle cartelle: se aggiungi una pagina, aggiungila qui.
export const APP_SEGMENTS = new Set([
  // sito pubblico
  "a",
  "autore",
  "categoria",
  "tag",
  "cerca",
  "feed",
  "p",
  "vecchi-link",
  // redazione
  "api",
  "accesso",
  "articoli",
  "archivio",
  "auth",
  "contatti",
  "esci",
  "invito",
  "linea-editoriale",
  "login",
  "profilo",
  "revisione",
  "utenti",
  "consumi-ia",
  "fonti",
  // file speciali
  "sitemap.xml",
  "sitemap-news.xml",
  "robots.txt",
  "llms.txt",
  "logo.png",
  "opengraph-image",
  "favicon.ico",
  "icon",
  "apple-icon",
  "manifest.webmanifest",
]);

const NUM = /^\d+$/;
const YEAR = /^(19|20)\d{2}$/;
const MONTH = /^(0?[1-9]|1[0-2])$/;
const DAY = /^(0?[1-9]|[12]\d|3[01])$/;

function segmentsOf(pathname: string) {
  return pathname
    .split("/")
    .filter(Boolean)
    .map((s) => {
      try {
        return decodeURIComponent(s).toLowerCase();
      } catch {
        return s.toLowerCase();
      }
    });
}

const enc = encodeURIComponent;

// Toglie in coda "/page/N", "/amp", "/feed" e restituisce il numero di pagina.
function stripTail(segs: string[]) {
  let page = 1;
  let s = [...segs];
  if (s.at(-1) === "amp") s = s.slice(0, -1);
  if (s.length >= 2 && s.at(-2) === "page" && NUM.test(s.at(-1)!)) {
    page = Number(s.at(-1));
    s = s.slice(0, -2);
  }
  return { segs: s, page };
}

const withPage = (path: string, page: number) => (page > 1 ? `${path}?pagina=${page}` : path);

/** Nuovo indirizzo per un vecchio URL di WordPress, o null se non è un vecchio URL. */
export function legacyRedirect(pathname: string, search: URLSearchParams): string | null {
  const raw = segmentsOf(pathname);
  const key = `/${raw.join("/")}`;
  if (LEGACY_MAP[key]) return LEGACY_MAP[key];

  // Home con parametri di WordPress: /?p=123, /?page_id=5, /?s=parola, /?paged=2
  if (raw.length === 0) {
    const id = search.get("p") ?? search.get("page_id");
    if (id && NUM.test(id)) return `/p/${id}`;
    const s = search.get("s")?.trim();
    if (s) return `/cerca?q=${enc(s)}`;
    const paged = search.get("paged");
    if (paged && NUM.test(paged) && Number(paged) > 1) return `/?pagina=${Number(paged)}`;
    return null;
  }

  const first = raw[0];

  // I percorsi del nuovo sito restano com'erano (anche /tag/x e /feed).
  if (APP_SEGMENTS.has(first)) {
    // ... tranne le code tipiche di WordPress: /tag/x/page/2, /tag/x/feed, /feed/rss2
    if (first === "tag" && raw.length > 2) {
      const { segs, page } = stripTail(raw);
      if (segs.length === 2) return withPage(`/tag/${enc(segs[1])}`, page);
      if (segs.length === 3 && segs[2] === "feed") return "/feed";
    }
    if (first === "feed" && raw.length > 1) return "/feed";
    return null;
  }

  const { segs, page } = stripTail(raw);
  if (segs.length === 0) return withPage("/", page); // /page/2

  switch (segs[0]) {
    case "category":
      // categorie annidate: /category/padre/figlia -> l'ultima
      return segs.length >= 2 ? withPage(`/categoria/${enc(segs.at(-1)!)}`, page) : null;
    case "author":
      return segs.length === 2 ? withPage(`/autore/${enc(segs[1])}`, page) : null;
    case "archives":
      // /archives/123 (permalink numerico)
      return segs.length === 2 && NUM.test(segs[1]) ? `/p/${segs[1]}` : null;
    case "comments":
      return segs[1] === "feed" ? "/feed" : null;
  }

  // Feed di un singolo articolo o categoria: /qualcosa/feed -> /feed
  if (segs.at(-1) === "feed") return "/feed";

  // Permalink con data: /2024/05/titolo, /2024/05/17/titolo, /2024/titolo
  if (YEAR.test(segs[0]) && segs.length >= 2) {
    const rest = segs.slice(1);
    if (rest.length && MONTH.test(rest[0]) && rest.length > 1) rest.shift();
    if (rest.length && DAY.test(rest[0]) && rest.length > 1) rest.shift();
    const slug = rest.at(-1)!;
    // Solo archivi per data (/2024/05) -> non esistono più: null (404).
    if (rest.length === 1 && !NUM.test(slug)) return `/a/${enc(slug)}`;
    return null;
  }

  return null;
}

const SLUG = /^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u;

/**
 * Per un percorso che il sito non serve (primo segmento sconosciuto) restituisce
 * lo slug da cercare tra gli articoli (l'ultimo segmento, es. permalink
 * "/%category%/%postname%/" o "/%postname%/"), altrimenti null.
 */
export function legacySlugCandidate(pathname: string): string | null {
  const raw = segmentsOf(pathname);
  if (!raw.length) return null;
  const first = raw[0];
  if (APP_SEGMENTS.has(first) || first.startsWith("_") || first.startsWith(".")) return null;
  if (first.startsWith("wp-") || first === "xmlrpc.php") return null;
  const { segs } = stripTail(raw);
  const slug = segs.at(-1);
  if (!slug || segs.length > 3 || !SLUG.test(slug) || slug.length > 200) return null;
  return slug;
}

/** true se il percorso non appartiene al sito (né vecchio URL né pagina nota). */
export function isUnknownPath(pathname: string) {
  const first = segmentsOf(pathname)[0];
  if (!first) return false;
  return !APP_SEGMENTS.has(first) && !first.startsWith("_") && !first.startsWith(".");
}
