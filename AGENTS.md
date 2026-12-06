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
4. Ogni decisione non ovvia (scelta tra alternative, cosa chiesta da Saul,
   vincolo esterno) aggiunge una riga datata in `docs/brain/decisioni.md`.
   Ogni lacuna scoperta o lavoro rimandato va in `docs/brain/aperto.md`.
5. Se trovi nel brain qualcosa che non corrisponde al codice, correggilo nella
   tua PR: il codice su `main` ha ragione, il brain deve seguirlo.
6. Mai valori segreti nel brain: solo nomi delle variabili e dove sono impostate.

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
