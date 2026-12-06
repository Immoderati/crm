# Lacune note e lavori aperti

Togli una riga quando è risolta (nella stessa PR).

## Da fare

- **Import WordPress** dal vecchio sito Hostinger: rimandato finché non c'è il
  dump. Media da caricare in Supabase Storage (`posts.storage_path`), poi
  `private.sync_wp_sequences()`.
- **Sito pubblico, pezzi mancanti**: autori e revisori non possono ancora
  scegliere categorie, tag o copertina (ci sono solo per gli articoli importati);
  l'app non aggiorna `terms.count` (il menu categorie usa `count > 0`); i
  vecchi URL di immoderati.it vanno reindirizzati a `/a/<slug>` dopo l'import
  (struttura dei permalink da scoprire); l'HTML di WordPress si mostra come
  testo semplice (`htmlToPlain`), senza immagini nel testo; un articolo
  inesistente risponde 200 con "noindex" (il `notFound` avviene in streaming).
- **Tipi del database**: lo script `npm run db:types` scrive
  `src/lib/supabase/database.types.ts`, che non esiste ancora; il codice usa tipi scritti a mano.

- **TypeScript 7**: passare quando `typescript-eslint` lo supporta (atteso
  con TypeScript 7.1 e la sua nuova API). Allora togliere la regola `ignore`
  di `typescript` in `.github/dependabot.yml` e la tilde `~6.0.3` in `package.json`.

## Da verificare o configurare (fuori dal codice)

- `MISTRAL_API_KEY` su Production e Preview: necessaria per filtro e dettatura.
- Vecchio progetto Vercel `immoderati-crm-prova` da eliminare (lo fa Saul).
- SMTP proprio per Supabase Auth: non configurato (recupero password ed
  email di cambio indirizzo arrivano solo ai membri del team Supabase).
- Backup notturno (`.github/workflows/backup.yml`): servono i Secrets GitHub
  `SUPABASE_DB_URL` e `BACKUP_PASSPHRASE`, chiesti a Saul, non confermati.
  Senza, il job finisce con un avviso e **non c'è nessun backup**.
- Branch protection su `main` con i controlli obbligatori `Lint`, `Typecheck`,
  `Test`, `Build`, `Secrets`: chiesta a Saul, non confermata (da qui non si può
  impostare).
- Piano Free di Supabase: il progetto va in pausa dopo un periodo senza attività.

## Limiti noti

- Test non coperti: le pagine nel browser (nessun test end-to-end) e la server
  action `acceptInvite` (la parte database degli inviti è coperta).
- Anteprime delle PR: non hanno `SUPABASE_SECRET_KEY` (è solo in Production),
  quindi lì il primo filtro non può salvare i controlli e non si manda in
  revisione. Scelta voluta: la chiave segreta del database live non va nelle anteprime.
- Il primo admin si imposta a mano con SQL (`README.md`).
