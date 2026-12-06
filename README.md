# Immoderati CRM

Gestionale di Immoderati: contatti e archivio dei contenuti del vecchio sito WordPress.

## Stack

- **Frontend e server**: Next.js 16 (App Router, TypeScript, Tailwind) su Vercel.
- **Database e login**: Supabase (Postgres + Auth), progetto `immoderati-crm`
  (ref `vgqjafwtuwfybpspwypw`, regione eu-central-1, piano Free).
- Nessun backend separato: la logica gira nelle Server Actions di Next.js e nelle
  regole di sicurezza (RLS) del database.

## Avvio in locale

```bash
cp .env.example .env.local
npm install
npm run dev
```

## Struttura

| Percorso | Contenuto |
| --- | --- |
| `src/proxy.ts`, `src/lib/supabase/proxy.ts` | Aggiorna la sessione e manda al login chi non è autenticato |
| `src/lib/supabase/` | Client Supabase per browser e server |
| `src/lib/auth.ts` | Utente corrente e ruolo (unico punto di accesso) |
| `src/app/login/` | Accesso, registrazione, uscita |
| `src/app/contatti/` | Elenco e inserimento contatti |
| `supabase/migrations/` | Schema del database, applicato in ordine |

## Utenti e ruoli

Chi si registra riceve il ruolo `pending` e non vede i dati. Un admin lo abilita:

```sql
update public.profiles set role = 'staff' where id = (select id from auth.users where email = '...');
```

Ruoli: `pending` (in attesa), `staff` (usa il CRM), `admin` (gestisce tutto, elimina, importa).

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
  da tutti; bozze, metadati, autori e impostazioni solo dallo staff. Scrive solo l'admin.

## Modifiche al database

Ogni modifica è un nuovo file in `supabase/migrations/` (`AAAAMMGGHHMMSS_nome.sql`),
applicato anche al progetto Supabase. Non modificare migrazioni già applicate.
