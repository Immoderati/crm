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
- Saul scrive in italiano: rispondigli in italiano.

## Design

- Token CSS in `src/app/globals.css` (`--background`, `--card`, `--muted`,
  `--primary`, `--brand` rosso, `--destructive`, `--radius`, ...). Tema chiaro e
  scuro automatico (`prefers-color-scheme`). Usa le classi Tailwind sui token
  (`bg-card`, `text-muted-foreground`, `text-brand`), non colori fissi.
- Componenti base in `src/components/ui/index.tsx`: riusali prima di scriverne di nuovi.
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
5. Un valore nuovo di un enum va in un file a parte (non si usa nella stessa transazione).
6. Non toccare le tabelle compatibili WordPress: crea tabelle nuove.
7. Va online da sola al merge ([deploy.md](deploy.md)). Aggiorna [dati.md](dati.md).

## Guida utenti

`docs/guida-autori-revisori.md`, regola fissa in `AGENTS.md`: ogni PR che cambia
cosa vede o fa un autore/revisore/admin la aggiorna nella stessa PR (passi
numerati, testo esatto dei pulsanti, nuovi errori in "Se qualcosa non va", data
in cima).

## Pull request

- Una PR per argomento, ramo `claude/...`, ribasato su `main`, **niente commit
  di merge**: Saul unisce con "Rebase and merge" (mai proporre "Squash and merge").
- Descrizione in italiano; spunta la lista del template (`.github/pull_request_template.md`):
  guida utenti e brain controllati.
