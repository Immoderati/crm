# Architettura

Redazione online di Immoderati: gli autori scrivono articoli con le fonti, un
filtro IA li controlla, i revisori li approvano o li rimandano. Gli articoli
pubblicati vanno sul **sito pubblico** per i lettori (senza login, "Social
First": condivisione in un tocco). C'è anche una rubrica contatti. Lo schema dei contenuti ricalca WordPress per importare il
vecchio archivio.

## Stack

- **Next.js 16** (App Router, React 19, TypeScript 6.0, Tailwind 4, Node 26) su **Vercel**.
  Attenzione: è una versione recente, leggi `node_modules/next/dist/docs/` prima
  di usare API di Next (vedi `AGENTS.md`). `next.config.ts` attiva
  `cacheComponents` e `partialPrefetching`. Il middleware si chiama **proxy**
  (`src/proxy.ts`).
- **Supabase**: Postgres + Auth. Nessun backend separato: la logica sta nelle
  Server Actions e nel database (RLS, trigger, funzioni RPC).
- **Mistral** per l'IA (testo e trascrizione), chiamato solo lato server. Vedi [ia.md](ia.md).

## Flusso di una richiesta

1. `src/proxy.ts` → `src/lib/supabase/proxy.ts` aggiorna la sessione Supabase e
   manda a `/login` chi non è autenticato; chi ha solo la password va a
   `/accesso/verifica` (2FA), sessioni troppo vecchie a `/esci`: vedi
   [accesso.md](accesso.md). Percorsi pubblici: `/login`, `/esci`,
   `/auth/*`, `/invito/*` e tutto il sito pubblico (`/`, `/a`, `/categoria`,
   `/tag`, `/autore`, `/cerca`, `/feed`, `/p`, sitemap, robots, `llms.txt`,
   immagini OG), per cui il proxy esce subito senza toccare la sessione. Prima
   ancora, i vecchi URL di WordPress ricevono un 301 e i percorsi sconosciuti
   vanno a `/vecchi-link` (redirect o 404 vero): vedi [seo.md](seo.md).
2. La pagina (Server Component) chiama `getCurrentUser()` di `src/lib/auth.ts`,
   **unico punto** che legge utente e ruolo, e controlla il ruolo con
   `canWrite` / `canReview` / `isAdmin`.
3. I moduli chiamano Server Actions (`actions.ts` accanto alla pagina), che usano
   il client Supabase dell'utente (`src/lib/supabase/server.ts`): le regole vere
   le fa rispettare il database ([dati.md](dati.md)), i controlli nell'app
   servono solo a mostrare la cosa giusta.
4. Esiti e errori tornano come parametri `?message=` / `?error=` nell'URL.

## Mappa delle cartelle

| Percorso | Contenuto |
| --- | --- |
| `src/app/(sito)/` | **Sito pubblico** (gruppo di route, layout con testata e piè di pagina): `page.tsx` = `/` ultimi articoli, `a/[slug]/` articolo + `opengraph-image.tsx`, `categoria/[slug]`, `tag/[slug]`, `autore/[slug]` (nicename o id), `cerca` |
| `src/app/feed/route.ts`, `sitemap.ts`, `sitemap-news.xml/`, `robots.ts`, `llms.txt/`, `logo.png/`, `vecchi-link/`, `not-found.tsx`, `p/[id]/route.ts`, `opengraph-image.tsx` | RSS, sitemap e sitemap Google News, robots, llms.txt, logo dell'editore, vecchi link WordPress, pagina 404, link breve `/p/<id>` → `/a/<slug>` (301), immagine social predefinita. Dettagli in [seo.md](seo.md) |
| `src/lib/public/` | `data.ts`: letture del sito pubblico, **sempre come `anon`** (client senza cookie), `use cache` + `cacheLife("minutes")` + `cacheTag("posts")`; `site.ts`: URL del sito, percorsi, fonti estratte dai link del testo, tempo di lettura, HTML WordPress → testo; `og.tsx`: immagine social 1200×630 e logo; `seo.ts` (titoli, descrizioni, canonici, JSON-LD), `sitemaps.ts`, `crawlers.ts` (robots), `legacy.ts` (vecchi URL), `llms.ts` |
| `src/components/public/` | `post-card` (`PostCard`, `LeadStory` apertura, `CompactItem` voce numerata, `PostGrid`, `SectionTitle`, `Kicker`), `listing` (`Listing` con `lead` = prima pagina della home: apertura + "Le altre notizie" + griglia), `nav-link` (voce di menu con `aria-current`, client), `share` (`ShareBar`, `ShareButton`, `FloatingShare`, `Toaster`: Web Share API + WhatsApp, Telegram, X, Facebook, LinkedIn, Bluesky, email, copia link; pannello = `popover` nativo), `site-chrome` (testata con sezioni, piè su tre colonne con copyright, paginazione), `term-page`, `json-ld`, icone dei social inline |
| `src/app/login/` | Accesso e uscita (niente registrazione pubblica) |
| `src/app/accesso/verifica/`, `src/components/mfa-form.tsx` | Secondo passaggio: registrazione dell'app dei codici o codice a 6 cifre ([accesso.md](accesso.md)) |
| `src/app/esci/route.ts` | Uscita (anche forzata: `?motivo=scaduta`, `inattivita`, `ovunque`) |
| `src/app/invito/[token]/` | Creazione account da link di invito |
| `src/app/auth/callback/route.ts` | Ritorno dai link email di Supabase |
| `src/app/articoli/` | Elenco "I miei articoli" (per i revisori anche "Bozze della Redazione IA da correggere"), `nuovo/`, `[id]/` (editor, filtro IA, revisione), `[id]/trasforma/` ("Trasforma in articolo"). Quasi tutta la logica editoriale è in `articoli/actions.ts` |
| `src/app/archivio/` | "Archivio": tutti gli articoli pubblicati, ricerca per titolo, filtro per autore (`?autore=<id>`), ordine per data (`?ordine=vecchi`), 50 per pagina (solo lettura, link al sito pubblico) |
| `src/app/revisione/` | Coda "Da revisionare" (revisori) |
| `src/app/linea-editoriale/` | Lettura (chi scrive) e `modifica/` (admin) |
| `src/app/utenti/` | Utenti, ruoli, inviti e "Azzera 2FA" (admin) |
| `src/app/fonti/` | Elenco fonti: lettura per chi scrive, aggiunta/modifica/rimozione per l'admin ([fonti.md](fonti.md)) |
| `src/app/consumi-ia/` | Consumi IA (admin): spesa del mese, chi usa l'IA, ultimi usi, limiti e prezzi per modello ([ia.md](ia.md#consumi-e-limiti)) |
| `src/app/profilo/` | Nome, email, password, "Esci da tutti i dispositivi" |
| `src/app/contatti/` | Rubrica contatti (tutti gli abilitati) |
| `src/app/api/termini/route.ts` + `src/lib/terms/` + `src/components/term-picker.tsx` | Suggerimenti di tag e selettore categorie/tag ([categorie-e-tag.md](categorie-e-tag.md)) |
| `src/app/api/trascrivi/route.ts` | Dettatura: audio → testo (Mistral Voxtral) |
| `src/app/api/cron/articolo-del-giorno/route.ts` + `src/lib/daily/` | Articolo del giorno scritto dall'IA, chiamato dal cron di `vercel.json` ([articolo-del-giorno.md](articolo-del-giorno.md)) |
| `src/components/app-shell.tsx` | Menu laterale e struttura delle pagine di lavoro; le voci dipendono dal ruolo |
| `src/components/ui/index.tsx` | Componenti base: `Button`, `Input`, `Textarea`, `Select`, `Field`, `Card`, `CardHeader`, `Alert`, `EmptyState`, `Avatar`, `Pill` |
| `src/components/*.tsx` | Pezzi specifici: `post-form`, `ai-report`, `ai-review-report`, `source-check` (riquadro "Fonti" e avviso fonti in elenco), `weak-sources`, `dictation`, `source-link-input`, `guideline-findings`, `invite-form`, `status-badge`, `simple-markdown` (titoli, elenchi, grassetto, citazioni `>`, `---`, immagini del bucket `media`; `variant="article"` e `sources` per il sito pubblico e per l'articolo nel CRM), `linkified` (con `sources`: link → etichetta "dominio ⁿ"), `mobile-nav`, `form-pending` |
| `src/lib/auth.ts` | Utente corrente, ruoli ed etichette dei ruoli; uscita forzata degli admin inattivi |
| `src/lib/session-policy.ts` | Regole pure di 2FA, durata delle sessioni e inattività ([accesso.md](accesso.md)) |
| `src/lib/posts.ts` | Etichette e colori degli stati, `slugify` (come WordPress), date in ora di Roma |
| `src/lib/supabase/` | Client browser/server/proxy; `admin.ts` usa la chiave segreta (inviti, controlli IA, registro dei consumi IA) |
| `src/lib/ai/` | Filtro IA, revisione assistita, standard, chiamate Mistral ([ia.md](ia.md)) |
| `src/lib/sources/` | `domains.ts` (elenco fonti, regola dei domini), `link-check.ts` (controllo dei link con difese SSRF, solo server), `server.ts` (letture e salvataggi) ([fonti.md](fonti.md)) |
| `scripts/migrate.mjs` | Migrazioni automatiche al deploy ([deploy.md](deploy.md)) |
| `supabase/migrations/` | Schema del database, un file per modifica ([dati.md](dati.md)) |
| `docs/guida-autori-revisori.md` | Guida per gli utenti (regola fissa in `AGENTS.md`) |
| `docs/brain/` | Questa base di conoscenza |
| `docs/backup-e-ripristino.md` | Backup notturno cifrato e ripristino passo per passo |
| `tests/unit/`, `tests/db/`, `vitest.config.mts` | Test automatici ([convenzioni.md](convenzioni.md#test)) |
| `.github/workflows/` | `ci.yml` (controlli su ogni PR), `backup.yml` (backup notturno), `import-wordpress.yml` e `clean-wordpress-content.yml` (a mano, vedi [importazione](importazione.md)) ([deploy.md](deploy.md)) |
| `.github/dependabot.yml` | Aggiornamenti automatici delle dipendenze |

## Pagine e ruoli

| Pagina | Chi la vede |
| --- | --- |
| `/articoli`, `/articoli/nuovo`, `/archivio`, `/linea-editoriale`, `/fonti` (modifica solo admin) | autore, revisore, admin |
| `/revisione` | revisore, admin |
| `/linea-editoriale/modifica`, `/utenti`, `/consumi-ia` | admin |
| `/contatti`, `/profilo` | tutti gli account abilitati (non `pending`) |
| `/`, `/a/*`, `/categoria/*`, `/tag/*`, `/autore/*`, `/cerca`, `/feed` | tutti, anche senza account (solo articoli pubblicati) |

Quando un revisore pubblica (`approve` in `articoli/actions.ts`) si chiama
`updateTag("posts")`: il sito pubblico mostra subito l'articolo. Il logo del
menu della redazione porta a `/articoli`; la voce "Sito pubblico" porta a `/`.
