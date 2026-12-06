# Deploy, migrazioni, variabili d'ambiente

## Deploy

- Repository `Immoderati/crm` (pubblico) collegato al progetto Vercel
  `immoderati-crm`. Ogni push su `main` = deploy di produzione
  (https://immoderati-crm-six.vercel.app, regione `fra1`). Ogni PR ha
  un'anteprima, protetta dal login Vercel.
- Le PR si uniscono con **"Rebase and merge"**: tieni il ramo ribasato su `main`,
  senza commit di merge ([decisioni.md](decisioni.md)).
- Dal container cloud `*.vercel.app` non è raggiungibile (proxy 403): per
  leggere il sito usa lo strumento Vercel `web_fetch_vercel_url`.

## Migrazioni automatiche

`npm run build` = `node scripts/migrate.mjs && next build`.

- `scripts/migrate.mjs` gira solo se `VERCEL_ENV=production` (o
  `MIGRATE_FORCE=1`): le anteprime delle PR **non** toccano il database.
- Applica in ordine i file `supabase/migrations/AAAAMMGGHHMMSS_nome.sql` non
  ancora presenti in `supabase_migrations.schema_migrations` (la stessa tabella
  del CLI Supabase), uno per transazione, con un advisory lock.
- Se un file fallisce: rollback, il build si ferma, resta online il deploy
  precedente. Correggi con una **nuova** migrazione, non modificare quelle già
  applicate.
- Attenzione: il codice nuovo va online subito dopo la migrazione. Se una PR
  cambia lo schema, il codice deve funzionare anche durante il passaggio (vedi
  il commento in `runCheck`, `src/lib/ai/check.ts`).
- In locale: `DATABASE_URL=... MIGRATE_FORCE=1 node scripts/migrate.mjs`.

## Variabili d'ambiente

Solo nomi, **mai valori** in questo repository (tranne la chiave pubblica in
`.env.example`, che è pubblica per definizione).

| Nome | Dove | A cosa serve |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel (tutti gli ambienti), `.env.example` | URL del progetto Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Vercel, `.env.example` | Chiave pubblica Supabase (browser e server) |
| `DATABASE_URL` | Vercel, **solo Production** | Stringa del Session pooler Supabase, usata solo da `scripts/migrate.mjs` |
| `DATABASE_SSL` | facoltativa | `off` per database locale senza SSL |
| `MIGRATE_FORCE` | solo a mano in locale | `1` forza le migrazioni fuori da Vercel |
| `MISTRAL_API_KEY` | Vercel (Production + Preview), solo server | Filtro IA, revisione assistita, dettatura |
| `MISTRAL_MODEL`, `MISTRAL_STT_MODEL` | facoltative | Cambiano i modelli Mistral |
| `SUPABASE_SECRET_KEY` | Vercel, **solo Production**, solo server | Crea gli account invitati già confermati (`src/lib/supabase/admin.ts`). Richiesta, non confermata |
| `VERCEL_ENV` | messa da Vercel | Decide se girano le migrazioni |

Aggiungi una variabile? Aggiorna questa tabella, `.env.example` (senza valore se
segreta) e, se l'utente deve impostarla, digli dove su Vercel.
