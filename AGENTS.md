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
