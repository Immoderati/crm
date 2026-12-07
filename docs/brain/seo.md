# SEO e motori di risposta IA

Come il sito pubblico si fa trovare da Google, Bing e dai motori che rispondono
con l'IA (ChatGPT, Claude, Perplexity, AI Overviews). Il codice sta in
`src/lib/public/` (funzioni pure, provate in `tests/unit/seo.test.ts` e
`tests/unit/legacy.test.ts`).

## Un solo indirizzo del sito

`siteUrl()` in `src/lib/public/site.ts`: `NEXT_PUBLIC_SITE_URL` se c'è, altrimenti
`https://$VERCEL_PROJECT_PRODUCTION_URL`. Canonici, sitemap, RSS, JSON-LD,
`llms.txt`, robots e anteprime social passano tutti da `absolute()`.
Robots e sitemap sono generati al deploy: dopo aver cambiato una variabile serve
un **nuovo deploy**. Il dominio vero (immoderati.it, registrato su SiteGround) è un
passo a parte: non toccare il DNS da qui.

## File e pagine

| Indirizzo | File | Note |
| --- | --- | --- |
| `/robots.txt` | `src/app/robots.ts` → `crawlers.ts` | Area redazione e `/cerca` esclusi; elenca le due sitemap |
| `/sitemap.xml` | `src/app/sitemap.ts` → `sitemaps.ts` | Home, articoli, categorie e tag con `count > 0`, autori. Legge a pagine da 1000 (limite di Supabase), fino a 45.000 articoli |
| `/sitemap-news.xml` | `src/app/sitemap-news.xml/route.ts` | Google News: solo articoli degli ultimi 2 giorni, max 1000. Calcolata a ogni richiesta |
| `/feed` | `src/app/feed/route.ts` | RSS 2.0 con testo intero e fonti (ultimi 30) |
| `/llms.txt` | `src/app/llms.txt/route.ts` → `llms.ts` | Vedi sotto: effetto non provato |
| `/logo.png` | `src/app/logo.png/route.tsx` | Logo 512×512 dell'editore (JSON-LD) |
| `/vecchi-link` | `src/app/vecchi-link/route.ts` | Vecchi link WordPress e 404 veri (vedi sotto) |

## Titoli, descrizioni, canonici (`seo.ts`)

- Modelli in italiano per tipo di pagina (`titles`, `descriptions`); il layout
  aggiunge " · Immoderati". Descrizioni tagliate a 155 caratteri su una parola.
- Ogni pagina ha il suo canonico; le pagine 2, 3, ... di un elenco hanno
  canonico `?pagina=N` (non la prima pagina: indicazione di Google).
- Il layout `(sito)` dichiara `max-image-preview:large` (anteprime grandi in
  Discover e Notizie). Le pagine "non trovato" hanno `noindex`.
- Barre finali: Next toglie la `/` finale con un 308 (impostazione predefinita);
  i vecchi URL con la barra fanno quindi 308 + 301, due passaggi accettati.

## Dati strutturati (JSON-LD)

Un blocco `@graph` per pagina (`src/components/public/json-ld.tsx`):

- articolo: `NewsArticle` (autore `Person` con `url` alla pagina autore, editore
  `NewsMediaOrganization` con logo, date ISO con fuso, immagine = copertina +
  anteprima 1200×630, sezione, parole chiave, **`citation`** = le fonti del
  testo) + `BreadcrumbList` (Home › categoria › articolo);
- home: `WebSite` (con `SearchAction`, che Google non mostra più dal 2024 ma
  resta valido) + `NewsMediaOrganization`;
- autore: `ProfilePage` con `Person`; categoria e tag: `CollectionPage` + `BreadcrumbList`.

Google non richiede proprietà obbligatorie per Article: quelle usate sono le
"consigliate". `citation` non dà risultati speciali in Google: serve a dire in
modo leggibile dalle macchine quali sono le fonti.

## Crawler IA (`crawlers.ts`)

Predefinito: tutti ammessi (un solo gruppo `*`). Con `SEO_BLOCCA_ADDESTRAMENTO_IA=1`
si aggiunge un gruppo che chiude tutto il sito ai crawler di **solo
addestramento** (`GPTBot`, `ClaudeBot`, `Google-Extended`, `Applebot-Extended`,
`meta-externalagent`, `CCBot`, `Bytespider`). Restano ammessi i motori di
risposta che citano e portano lettori (`OAI-SearchBot`, `ChatGPT-User`,
`Claude-SearchBot`, `Claude-User`, `PerplexityBot`, `Perplexity-User`) e,
ovviamente, Googlebot e Bingbot. `Google-Extended` vale anche per le risposte
dei prodotti Google fuori dalla ricerca (es. app Gemini), non per Search né per
le AI Overviews (quelle si regolano in Search Console). Attenzione: un crawler
segue solo il gruppo più specifico che lo nomina.

## llms.txt

Generato da solo (descrizione, indici, ultimi 50 articoli). **Nessun effetto
provato**: a fine 2026 Google ha detto di non usarlo, gli altri non hanno
dichiarato nulla e gli studi non trovano più citazioni nei siti che lo hanno.
Tenuto perché costa zero; non aspettarsi risultati.

## Vecchi URL di WordPress (`legacy.ts`)

Nel proxy, prima del login: `legacyRedirect` fa 301 per i permalink tipici
(`/2024/05/17/slug/`, `/?p=123`, `/?s=`, `/category/x/`, `/author/x/`,
`/page/2/`, `/archives/123`, feed) e per la mappa `LEGACY_MAP` (casi singoli,
vuota finché non c'è il dump). Un percorso con primo segmento sconosciuto viene
riscritto su `/vecchi-link`: se l'ultimo segmento è lo slug di un articolo
pubblicato → 301 a `/a/<slug>`, altrimenti **404 vero** con pagina in HTML
semplice (`not-found-html.ts`). `APP_SEGMENTS` deve contenere ogni cartella di
`src/app`: un test lo controlla.

## Misura

- Verifica di proprietà con meta tag: `GOOGLE_SITE_VERIFICATION` e
  `BING_SITE_VERIFICATION` (layout radice). Su un sottodominio `vercel.app` si
  usa la proprietà "prefisso URL"; con immoderati.it meglio la verifica DNS.
- Nessuna analisi del traffico nel codice: Search Console e Bing Webmaster
  bastano per ora (Bing importa anche da Search Console). Opzione futura:
  Vercel Web Analytics (senza cookie), da decidere con il proprietario.

## Core Web Vitals

Font con `next/font` (nessuna richiesta esterna), copertina dell'articolo con
`fetchPriority="high"` e proporzione fissa 16:9 (niente salti di layout), prima
scheda della home `eager` + `high`, le altre `lazy`. Le immagini restano `<img>`
(domini esterni dell'archivio).
