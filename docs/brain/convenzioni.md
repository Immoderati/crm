# Convenzioni

## Lingua

- **Tutto ciò che vede l'utente è in italiano semplice**: pulsanti, messaggi,
  errori, anche gli errori sollevati dal database (`raise exception '...'` in
  italiano, perché arrivano all'utente: `dbMessage` in `src/app/articoli/actions.ts`
  mostra il testo degli errori `P0001`, per gli altri usa un messaggio generico).
- Commenti nel codice e nelle migrazioni in italiano; nomi di variabili e
  funzioni in inglese (le costanti di dominio come `STANDARD` usano parole italiane).
- Commit e titoli PR in italiano, al presente, che dicono cosa cambia per chi usa
  la piattaforma.
- Il proprietario scrive in italiano: rispondi in italiano.
- **Il repo è pubblico: mai il nome, il login GitHub o l'email del proprietario**
  in codice, docs, commit, PR, issue o commenti (regola in `AGENTS.md`). Scrivi
  "il proprietario". Niente righe "Requested by ..." nelle PR, niente assegnazioni
  o richieste di review a suo nome senza il suo ok. Unica eccezione voluta: il
  copyright "© 2026 saugion" (link al profilo GitHub) nel piè del sito pubblico
  (`SiteFooter`) e nel `README.md`.

## Design

- Token CSS in `src/app/globals.css` (`--background`, `--card`, `--muted`,
  `--primary`, `--brand` rosso, `--destructive`, `--radius`, ...). Tema chiaro e
  scuro automatico (`prefers-color-scheme`). Usa le classi Tailwind sui token
  (`bg-card`, `text-muted-foreground`, `text-brand`), non colori fissi.
- Componenti base in `src/components/ui/index.tsx`: riusali prima di scriverne di nuovi.
- **Sito pubblico** (`src/app/(sito)/`, `src/components/public/`): stile da
  giornale. Titoli e testo degli articoli in `font-display` (Newsreader, caricato
  con `next/font` solo nel layout `(sito)`; fuori ricade sul serif di sistema),
  interfaccia in Geist. Il rosso `brand` solo per categorie (maiuscoletto),
  numeri delle fonti e dettagli; i pulsanti principali sono `bg-primary`
  (inchiostro). Schede senza bordo: filetto `border-t-2 border-foreground` in
  alto; senza copertina niente riquadro finto, solo testo.
- Icone da `lucide-react`. Unione classi con `cn` (`src/lib/utils.ts`).
- Ogni pagina di lavoro sta dentro `AppShell` (menu laterale; su telefono
  `mobile-nav.tsx` con `<dialog>`).

## Aggiungere una pagina

1. Cartella in `src/app/<nome>/` con `page.tsx`. Schema usato ovunque: la pagina
   esportata rende `<Suspense fallback={<ShellFallback />}>` con dentro un
   componente async (serve con `cacheComponents`); vedi `src/app/articoli/page.tsx`.
2. Prima riga del componente async: `const user = await getCurrentUser()`.
   Utente `pending` → `PendingNotice`; ruolo sbagliato → `NotAllowed`.
3. Se è una pagina pubblica, aggiungila a `PUBLIC_PATHS` in `src/lib/supabase/proxy.ts`.
   **Ogni nuova cartella di primo livello** (anche nel gruppo `(sito)`) va in
   `APP_SEGMENTS` di `src/lib/public/legacy.ts`, altrimenti il proxy la tratta
   come vecchio link WordPress (un test lo segnala). Pagina del sito pubblico?
   Titolo e descrizione dai modelli di `src/lib/public/seo.ts` e un blocco
   `<JsonLd>` ([seo.md](seo.md)).
4. Voce di menu in `src/components/app-shell.tsx`, condizionata al ruolo.
5. Modifiche in `actions.ts` accanto (`"use server"`), esito con
   `redirect` e `?message=` / `?error=`.
6. Il permesso vero va **nel database** (RLS / funzione), non solo nella pagina.
7. Aggiorna la guida utenti e il brain ([architettura.md](architettura.md)).

## Aggiungere una migrazione

1. Nuovo file `supabase/migrations/AAAAMMGGHHMMSS_nome.sql`, con timestamp
   successivo all'ultimo. **Mai modificare un file già su `main`.**
2. Commento iniziale in italiano: cosa e perché.
3. Funzioni: `set search_path = ''`, nomi qualificati (`public.`, `private.`),
   helper in `private`; `revoke ... from public, anon` e `grant` esplicito.
4. Ogni tabella nuova: `enable row level security` + policy con nome leggibile
   (`"tabella: cosa chi"`). Usa `(select private.is_xxx())` nelle policy.
   In più la policy restrittiva `"2FA richiesta"` (copia da
   `20261207100000_mfa_required.sql`): senza, `tests/db/mfa.test.ts` fallisce.
5. Un valore nuovo di un enum va in un file a parte (non si usa nella stessa transazione).
6. Non toccare le tabelle compatibili WordPress: crea tabelle nuove.
7. Va online da sola al merge ([deploy.md](deploy.md)). Aggiorna [dati.md](dati.md).

## Test

Regola fissa in `AGENTS.md`: ogni PR tiene verde la CI e non indebolisce i test.

- `npm run test:unit`: `tests/unit/`, logica pura; Mistral sempre finto
  (`tests/unit/mistral-mock.ts`), `server-only` sostituito da un modulo vuoto
  (`vitest.config.mts`).
- `npm run test:db:start` poi `npm run test:db`: `tests/db/` su Postgres 17 in
  Docker (porta 54329). `global-setup.ts` ricrea `immoderati_test`, applica
  `supabase-shim.sql` (ruoli `anon`/`authenticated`/`service_role`,
  `auth.users`, `auth.uid()` dal JWT, permessi predefiniti di Supabase) e poi
  le migrazioni con `scripts/migrate.mjs`. Rifiuta indirizzi non locali.
- Ogni test è una transazione annullata: `withDb(async (db) => ...)`,
  `db.user("autore")`, `db.as(utente | "anon" | "system")`, `db.fails(sql, [], /msg/)`,
  `db.draft`, `db.aiCheck`, `db.pending` (`tests/db/helpers.ts`).
- Nuova policy, ruolo, tabella o RPC = nuovi test in `tests/db/` nella stessa PR.
- Il finto Supabase non è Supabase vero (niente GoTrue, Storage, PostgREST):
  copre RLS, trigger e funzioni SQL, non le chiamate HTTP.

## Guida utenti

`docs/guida-autori-revisori.md`, regola fissa in `AGENTS.md`: ogni PR che cambia
cosa vede o fa un autore/revisore/admin la aggiorna nella stessa PR (passi
numerati, testo esatto dei pulsanti, nuovi errori in "Se qualcosa non va", data
in cima).

## Pull request

- Una PR per argomento, ramo `claude/...`, ribasato su `main`, **niente commit
  di merge**: il proprietario unisce con "Rebase and merge" (mai proporre "Squash and merge").
- Descrizione in italiano; spunta la lista del template (`.github/pull_request_template.md`):
  guida utenti e brain controllati.
