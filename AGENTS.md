# LEGGI PRIMA: il brain del progetto (regola fissa, nessuna eccezione)

`docs/brain/` è la memoria tecnica del progetto: com'è fatto, perché, cosa manca.

1. **All'inizio di ogni lavoro leggi `docs/brain/README.md`** e le pagine che la
   sua tabella indica per il tuo compito. Non ristudiare tutto il codice da zero:
   parti dal brain e apri solo i file che ti servono.
2. **Ogni pull request aggiorna il brain nella stessa PR. Ogni PR, senza
   eccezioni.** Se cambi architettura, cartelle, pagine, tabelle, ruoli,
   permessi, stati, IA, variabili d'ambiente, deploy, servizi esterni o
   convenzioni, aggiorna la pagina giusta di `docs/brain/`.
3. **Se la PR non cambia nulla di tutto questo**, controlla comunque le pagine
   che riguardano i file toccati e scrivi nella descrizione della PR:
   "Brain controllato: nessun aggiornamento necessario (pagine controllate: ...)".
   Una PR senza aggiornamento del brain e senza questa frase **non è finita**.
4. Ogni decisione non ovvia (scelta tra alternative, cosa chiesta dal proprietario,
   vincolo esterno) aggiunge una riga datata in `docs/brain/decisioni.md`.
   Ogni lacuna scoperta o lavoro rimandato va in `docs/brain/aperto.md`.
5. Se trovi nel brain qualcosa che non corrisponde al codice, correggilo nella
   tua PR: il codice su `main` ha ragione, il brain deve seguirlo.
6. Mai valori segreti nel brain: solo nomi delle variabili e dove sono impostate.

## Privacy del proprietario (regola fissa)

Il repository è **pubblico**. Il nome, il login GitHub e l'email del
proprietario del progetto non devono comparire **da nessuna parte** di pubblico:
codice, commenti, docs, brain, messaggi di commit, titoli e descrizioni di PR,
issue, commenti su GitHub. Scrivi "il proprietario" (o "l'admin").

- Non aggiungere righe di attribuzione con il suo nome nelle PR, anche se uno
  strumento le propone.
- Unica eccezione voluta: la riga di copyright "© 2026 saugion" con link al
  profilo GitHub, nel piè di pagina del sito pubblico e nel `README.md`.
- Non assegnargli PR e non chiedergli review a suo nome senza il suo ok.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Guida per autori e revisori (regola fissa)

Il file `docs/guida-autori-revisori.md` è la guida d'uso per chi scrive (autore)
e chi controlla (revisore). Deve sempre descrivere la piattaforma com'è oggi.

- Ogni PR che cambia cosa vede o cosa fa un autore o un revisore (pagine,
  pulsanti, messaggi, permessi, ruoli, stati di un contenuto, email inviate)
  aggiorna la guida **nella stessa PR**. Una PR così senza aggiornamento della
  guida non è finita.
- Quando una funzione segnata "in arrivo" viene realizzata, togli il segno e
  scrivi i passi veri. Non descrivere funzioni che non esistono ancora, se non
  sotto "in arrivo".
- Stile: italiano semplice, passi numerati e brevi, una azione per passo, scrivi
  il testo esatto dei pulsanti tra virgolette e cosa succede dopo. Niente gergo
  tecnico. Se aggiungi un nuovo messaggio di errore, aggiungilo anche alla
  sezione "Se qualcosa non va".
- Aggiorna la data "Ultimo aggiornamento" in cima alla guida.

## Test automatici e CI (regola fissa)

Ogni PR deve tenere **verdi** tutti i controlli della CI
(`.github/workflows/ci.yml`): `Lint`, `Typecheck`, `Test`, `Build`, `Secrets`.
Una PR con un controllo rosso non è finita. Non disattivare, saltare o
indebolire un test per farlo passare: se un test fallisce, correggi il codice
(o il test, se era sbagliato, spiegando perché nella PR).

Come provare in locale:

```bash
npm run lint
npm run typecheck              # next typegen + tsc
npm run test:unit              # logica pura, Mistral finto (nessuna rete)
npm run test:db:start          # Postgres 17 usa e getta in Docker, porta 54329
npm run test:db                # permessi, RLS, flusso editoriale, inviti
npm run test:db:stop
```

- I test del database (`tests/db/`) ricreano da zero il database
  `immoderati_test` su un Postgres **locale** (`TEST_DATABASE_URL`, predefinito
  `postgres://postgres:postgres@localhost:54329/postgres`), applicano una finta
  base Supabase (`tests/db/supabase-shim.sql`) e poi tutte le migrazioni con
  `scripts/migrate.mjs`. Rifiutano indirizzi non locali: **mai** il database live.
- Ogni test gira in una transazione annullata alla fine (`withDb` in
  `tests/db/helpers.ts`); per agire come un utente usa `db.as(utente)`.
- Ogni nuova regola di permessi, nuovo ruolo, nuova tabella o nuova funzione
  RPC arriva con i suoi test in `tests/db/` nella stessa PR.
- Ogni chiamata a un servizio IA si prova con risposte finte
  (`tests/unit/mistral-mock.ts`), mai con la chiave vera.
- I test segnati `it.fails` con "FALLA NOTA" descrivono falle conosciute
  ancora aperte: quando le chiudi, togli `.fails`.

## Backup e segreti

- Il backup notturno del database live e il ripristino sono descritti in
  `docs/backup-e-ripristino.md`.
- Nessuna chiave nel repository: solo i valori pubblici `NEXT_PUBLIC_*` in
  `.env.example`. Le chiavi stanno su Vercel (app) e nei Secrets di GitHub
  (backup). Il controllo `Secrets` (gitleaks) blocca le PR con chiavi.
- Dependabot (`.github/dependabot.yml`) apre ogni lunedì PR di aggiornamento:
  si uniscono solo con la CI verde.
