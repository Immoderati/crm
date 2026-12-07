# Backup e ripristino del database

Ultimo aggiornamento: 6 dicembre 2026

Il progetto Supabase `immoderati-crm` è sul piano **Free**: Supabase **non fa
backup** dei progetti Free (i backup giornalieri partono dal piano Pro, 25 $/mese,
7 giorni di storico; il ripristino a un minuto preciso, "PITR", è un'aggiunta del
Pro da circa 100 $/mese). Per questo il backup lo fa GitHub, ogni notte, con il
workflow `.github/workflows/backup.yml`.

## Come funziona

1. Ogni notte alle 02:23 UTC GitHub esporta il database live con il comando
   ufficiale `supabase db dump`, in tre file: `roles.sql` (ruoli), `schema.sql`
   (tabelle, regole, funzioni) e `data.sql` (i dati, compresi gli account).
2. I tre file vengono compressi e **cifrati** (GPG, AES-256) con una frase segreta.
   Serve perché il repository è pubblico: chiunque abbia un account GitHub può
   scaricare i file prodotti dai workflow, ma senza la frase non può aprirli.
3. Il file cifrato resta su GitHub per **30 giorni** (Actions → "Backup database"
   → l'esecuzione del giorno → sezione "Artifacts").

Il backup non tocca il database: legge e basta.

## Da fare una volta (proprietario)

1. Su Supabase apri il progetto `immoderati-crm` → **Connect** → scheda
   **Session pooler** e copia la stringa (inizia con `postgresql://postgres.`).
   Sostituisci `[YOUR-PASSWORD]` con la password del database. È la stessa
   stringa già messa su Vercel come `DATABASE_URL`.
2. Inventa una frase lunga (almeno 6 parole a caso) e **salvala nel tuo
   gestore di password**. Senza questa frase i backup non si possono aprire:
   non tenerla solo su GitHub.
3. Su GitHub apri il repository → **Settings** → **Secrets and variables** →
   **Actions** → **New repository secret**, e crea:
   - `SUPABASE_DB_URL` = la stringa del punto 1;
   - `BACKUP_PASSPHRASE` = la frase del punto 2.
4. Vai su **Actions** → **Backup database** → **Run workflow** per fare subito
   il primo backup e controllare che finisca in verde.

Finché i segreti mancano, il workflow finisce con un avviso giallo e non fa niente.

Nota: GitHub sospende i workflow programmati di un repository pubblico dopo
60 giorni senza nuovi commit. Se succede, GitHub manda un'email: basta
riattivarlo da Actions.

## Ripristino

Il ripristino si fa **solo a mano**, da un computer, e solo dopo aver deciso
cosa ripristinare. Il modo più sicuro è ripristinare in un **progetto Supabase
nuovo** e poi, se va tutto bene, puntare l'app sul nuovo progetto. Non
sovrascrivere il database live senza una copia.

Serve: `gpg`, `psql` (PostgreSQL 17) e la frase `BACKUP_PASSPHRASE`.

Attenzione: il piano Free permette solo due progetti attivi e oggi sono già
due (`immoderati-crm` ed `emendamentopoli`). Per creare il progetto nuovo
bisogna mettere in pausa l'altro, oppure passare al piano Pro.

1. Su GitHub apri **Actions** → **Backup database**, scegli l'esecuzione del
   giorno che vuoi e scarica l'artifact (è uno zip con dentro un file `.gpg`).
2. Decifra e scompatta:

   ```bash
   unzip immoderati-db-AAAAMMGG-HHMM.zip
   gpg --decrypt immoderati-db-AAAAMMGG-HHMM.tar.gz.gpg | tar -xz
   ```

   `gpg` chiede la frase. Escono `roles.sql`, `schema.sql`, `data.sql`.
3. Crea un progetto Supabase nuovo e copia la sua stringa **Session pooler**
   (come al punto 1 sopra).
4. Ripristina tutto in una sola transazione (se qualcosa fallisce non cambia niente):

   ```bash
   psql \
     --single-transaction \
     --variable ON_ERROR_STOP=1 \
     --file roles.sql \
     --file schema.sql \
     --command 'SET session_replication_role = replica' \
     --file data.sql \
     --dbname "STRINGA_DEL_NUOVO_PROGETTO"
   ```

5. Controlla nel nuovo progetto (Table Editor) che ci siano articoli, profili e
   account.
6. Per usare il nuovo progetto: su Vercel cambia `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` e
   `DATABASE_URL`, e su GitHub `SUPABASE_DB_URL`; poi rifai il deploy.

Cosa non c'è nel backup: i file caricati in Supabase Storage (per ora non ne
usiamo) e le impostazioni del pannello Supabase (Auth, email, URL di redirect),
che vanno rifatte a mano nel progetto nuovo.

Fonte: [Supabase, Database Backups](https://supabase.com/docs/guides/platform/backups)
e [Backup and restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).

## Prova di ripristino

Una volta ogni tre mesi conviene provare i punti 1–5 su un progetto di prova e
cancellarlo dopo: un backup mai provato non è un backup.
