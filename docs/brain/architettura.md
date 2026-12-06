# Architettura

Redazione online di Immoderati: gli autori scrivono articoli con le fonti, un
filtro IA li controlla, i revisori li approvano o li rimandano. C'è anche una
rubrica contatti. Lo schema dei contenuti ricalca WordPress per importare il
vecchio archivio.

## Stack

- **Next.js 16** (App Router, React 19, TypeScript, Tailwind 4) su **Vercel**.
  Attenzione: è una versione recente, leggi `node_modules/next/dist/docs/` prima
  di usare API di Next (vedi `AGENTS.md`). `next.config.ts` attiva
  `cacheComponents` e `partialPrefetching`. Il middleware si chiama **proxy**
  (`src/proxy.ts`).
- **Supabase**: Postgres + Auth. Nessun backend separato: la logica sta nelle
  Server Actions e nel database (RLS, trigger, funzioni RPC).
- **Mistral** per l'IA (testo e trascrizione), chiamato solo lato server. Vedi [ia.md](ia.md).

## Flusso di una richiesta

1. `src/proxy.ts` → `src/lib/supabase/proxy.ts` aggiorna la sessione Supabase e
   manda a `/login` chi non è autenticato. Percorsi pubblici: `/`, `/login`,
   `/auth/*`, `/invito/*`.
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
| `src/app/page.tsx` | Pagina iniziale pubblica |
| `src/app/login/` | Accesso e uscita (niente registrazione pubblica) |
| `src/app/invito/[token]/` | Creazione account da link di invito |
| `src/app/auth/callback/route.ts` | Ritorno dai link email di Supabase |
| `src/app/articoli/` | Elenco "I miei articoli", `nuovo/`, `[id]/` (editor, filtro IA, revisione). Quasi tutta la logica editoriale è in `articoli/actions.ts` |
| `src/app/revisione/` | Coda "Da revisionare" (revisori) |
| `src/app/linea-editoriale/` | Lettura (chi scrive) e `modifica/` (admin) |
| `src/app/utenti/` | Utenti, ruoli e inviti (admin) |
| `src/app/profilo/` | Nome, email, password |
| `src/app/contatti/` | Rubrica contatti (tutti gli abilitati) |
| `src/app/api/trascrivi/route.ts` | Dettatura: audio → testo (Mistral Voxtral) |
| `src/components/app-shell.tsx` | Menu laterale e struttura delle pagine di lavoro; le voci dipendono dal ruolo |
| `src/components/ui/index.tsx` | Componenti base: `Button`, `Input`, `Textarea`, `Select`, `Field`, `Card`, `CardHeader`, `Alert`, `EmptyState`, `Avatar`, `Pill` |
| `src/components/*.tsx` | Pezzi specifici: `post-form`, `ai-report`, `ai-review-report`, `dictation`, `source-link-input`, `guideline-findings`, `invite-form`, `status-badge`, `simple-markdown`, `linkified`, `mobile-nav`, `form-pending` |
| `src/lib/auth.ts` | Utente corrente, ruoli ed etichette dei ruoli |
| `src/lib/posts.ts` | Etichette e colori degli stati, `slugify` (come WordPress), date in ora di Roma |
| `src/lib/supabase/` | Client browser/server/proxy; `admin.ts` usa la chiave segreta (solo inviti) |
| `src/lib/ai/` | Filtro IA, revisione assistita, standard, chiamate Mistral ([ia.md](ia.md)) |
| `scripts/migrate.mjs` | Migrazioni automatiche al deploy ([deploy.md](deploy.md)) |
| `supabase/migrations/` | Schema del database, un file per modifica ([dati.md](dati.md)) |
| `docs/guida-autori-revisori.md` | Guida per gli utenti (regola fissa in `AGENTS.md`) |
| `docs/brain/` | Questa base di conoscenza |
| `docs/backup-e-ripristino.md` | Backup notturno cifrato e ripristino passo per passo |
| `tests/unit/`, `tests/db/`, `vitest.config.mts` | Test automatici ([convenzioni.md](convenzioni.md#test)) |
| `.github/workflows/` | `ci.yml` (controlli su ogni PR) e `backup.yml` (backup notturno) ([deploy.md](deploy.md)) |
| `.github/dependabot.yml` | Aggiornamenti automatici delle dipendenze |

## Pagine e ruoli

| Pagina | Chi la vede |
| --- | --- |
| `/articoli`, `/articoli/nuovo`, `/linea-editoriale` | autore, revisore, admin |
| `/revisione` | revisore, admin |
| `/linea-editoriale/modifica`, `/utenti` | admin |
| `/contatti`, `/profilo` | tutti gli account abilitati (non `pending`) |
