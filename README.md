# Immoderati CRM

Gestionale di Immoderati: contatti e archivio dei contenuti del vecchio sito WordPress.

> Per capire il progetto parti da [`docs/brain/`](docs/brain/README.md): architettura,
> dati, IA, deploy, convenzioni e decisioni, sempre aggiornati.

## Stack

- **Frontend e server**: Next.js 16 (App Router, TypeScript, Tailwind) su Vercel.
- **Database e login**: Supabase (Postgres + Auth), progetto `immoderati-crm`
  (ref `vgqjafwtuwfybpspwypw`, regione eu-central-1, piano Free).
- Nessun backend separato: la logica gira nelle Server Actions di Next.js e nelle
  regole di sicurezza (RLS) del database.

## Avvio in locale

Serve Node 26 (vedi `.nvmrc`; con nvm: `nvm use`).

```bash
cp .env.example .env.local
npm install
npm run dev
```

## Test e controlli

Ogni PR passa da GitHub Actions: `Lint`, `Typecheck`, `Test`, `Build`, `Secrets`.
Come lanciarli in locale e le regole: vedi `AGENTS.md` ("Test automatici e CI").
Backup del database: `docs/backup-e-ripristino.md`.

## Struttura

| Percorso | Contenuto |
| --- | --- |
| `src/proxy.ts`, `src/lib/supabase/proxy.ts` | Aggiorna la sessione e manda al login chi non è autenticato |
| `src/lib/supabase/` | Client Supabase per browser e server |
| `src/lib/auth.ts` | Utente corrente e ruolo (unico punto di accesso) |
| `src/app/login/` | Accesso, registrazione, uscita |
| `src/app/contatti/` | Elenco e inserimento contatti |
| `src/app/(sito)/` | Sito pubblico senza login: `/` ultimi articoli, `/a/<slug>` articolo (+ immagine social), `/categoria/<slug>`, `/tag/<slug>`, `/autore/<slug o id>`, `/cerca?q=` |
| `src/app/feed`, `sitemap.ts`, `robots.ts`, `p/[id]` | RSS (`/feed`), sitemap, robots, link breve `/p/<id>` |
| `src/lib/public/` | Dati del sito pubblico: letti sempre come `anon` (solo pubblicati), in cache `use cache` (1 minuto) e aggiornati subito con `updateTag("posts")` quando un revisore pubblica |
| `src/components/public/` | Schede articolo, barra "Condividi" (Web Share API + WhatsApp, Telegram, X, Facebook, LinkedIn, Bluesky, email, copia link) |
| `supabase/migrations/` | Schema del database, applicato in ordine |

## Utenti e ruoli

Gli account si creano **solo su invito**: in `/utenti` un admin crea un link
`/invito/<codice>` con il ruolo già scelto (tabella `invites`, solo l'hash
sha256 del codice, scadenza 48 ore verificata dal database, uso singolo). Il
trigger `private.handle_new_user` assegna il ruolo e consuma l'invito; gli
inviti scaduti vengono cancellati da `private.purge_expired_invites()` a ogni
creazione/elenco/uso. Con `SUPABASE_SECRET_KEY` (solo su Vercel, solo lato
server) l'account dell'invitato viene creato già confermato, senza email; senza
la chiave si usa la registrazione normale di Supabase. Chi si registra senza
invito (solo via API) resta `pending`. Il primo admin va impostato a mano:

```sql
update public.profiles set role = 'admin' where id = (select id from auth.users where email = '...');
```

Ruoli: `pending` (in attesa), `staff` (solo contatti), `autore` (scrive articoli),
`revisore` (approva o rimanda gli articoli degli altri, può anche scrivere),
`admin` (gestisce tutto, elimina, importa).

## Flusso editoriale

Stati WordPress in `posts.status`: `draft` (Bozza) → `pending` (In revisione) →
`publish` (Pubblicato), oppure `pending` → `draft` con nota del revisore.

- Le transizioni passano dalle funzioni RPC `create_draft`, `submit_post`,
  `approve_post`, `request_changes` (security invoker: valgono RLS e trigger).
- I trigger `posts_workflow_*` impongono le regole anche a chi scrive direttamente
  sulla tabella: l'autore cambia solo le sue bozze, solo un revisore pubblica,
  nessuno approva i propri articoli (tranne l'admin).
- Ogni account che scrive è collegato a una riga di `authors` (`profile_id`),
  creata al primo articolo; se l'admin imposta `profiles.legacy_author_id`, si usa
  l'autore del vecchio sito e i suoi articoli importati diventano suoi.
- Note e storico in `post_reviews` (tabella nuova: le tabelle WordPress non cambiano).
- Admin e import lato server (senza utente) non hanno vincoli.

## Compatibilità con WordPress

Lo schema ricalca le tabelle WordPress, così l'archivio si importa senza
trasformazioni e mantiene ID, slug e legami. La colonna `id` contiene l'ID
originale di WordPress.

| WordPress | Supabase |
| --- | --- |
| `wp_posts` (articoli, pagine, allegati, revisioni) | `posts` |
| `wp_postmeta` | `post_meta` |
| `wp_terms` + `wp_term_taxonomy` | `terms` (`id` = `term_taxonomy_id`, `wp_term_id` = `term_id`) |
| `wp_term_relationships` | `post_terms` |
| `wp_termmeta` | `term_meta` |
| `wp_users` | `authors` (autori storici, non account di login) |
| `wp_usermeta` | `author_meta` |
| `wp_comments` | `comments` |
| `wp_commentmeta` | `comment_meta` |
| `wp_options` | `site_options` |

Note per l'import:

- Le date WordPress vanno prese dalle colonne `*_gmt` (es. `post_date_gmt` → `published_at`).
- `post_author` → `author_id`, `post_parent` → `parent_id` (0 diventa `null`).
- I file media vanno caricati in Supabase Storage; il percorso si salva in
  `posts.storage_path` (il valore originale resta in `post_meta` `_wp_attached_file`).
- Dopo l'import eseguire `select private.sync_wp_sequences();` per riallineare
  gli ID automatici.
- Visibilità: articoli, pagine e media pubblicati (senza password) sono leggibili
  da tutti; bozze e articoli in revisione solo dal loro autore e dai revisori;
  autori e impostazioni dagli account abilitati. Oltre al flusso editoriale,
  scrive solo l'admin.

## Modifiche al database

Ogni modifica è un nuovo file in `supabase/migrations/` (`AAAAMMGGHHMMSS_nome.sql`).
Non modificare migrazioni già applicate.

Le migrazioni si applicano **da sole** (come Flyway), dentro il deploy: il comando
`npm run build` esegue prima `scripts/migrate.mjs`, che applica in ordine i file non
ancora registrati in `supabase_migrations.schema_migrations` (la stessa tabella del
CLI Supabase). Ogni file è in una transazione: se uno fallisce si annulla e il deploy
si ferma, quindi il sito vecchio resta online. Le migrazioni girano solo nei deploy
di **produzione** (`VERCEL_ENV=production`), mai nelle anteprime delle PR.

Impostazione una tantum: su Vercel (Settings → Environment Variables, solo
Production) serve `DATABASE_URL`, la stringa di connessione al database
(Supabase → Connect → Session pooler, con la password del database).

Per provarle in locale: `DATABASE_URL=... MIGRATE_FORCE=1 node scripts/migrate.mjs`.

## Copyright

© 2026 [saugion](https://github.com/saugion)
