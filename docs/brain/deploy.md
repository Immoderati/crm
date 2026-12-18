# Deploy, migrazioni, variabili d'ambiente

## Deploy

- Repository `Immoderati/crm` (pubblico) collegato al progetto Vercel
  `immoderati-crm`. Ogni push su `main` = deploy di produzione
  (https://immoderati-crm-six.vercel.app, regione `fra1`). Ogni PR ha
  un'anteprima, protetta dal login Vercel.
- Le PR si uniscono con **"Rebase and merge"**: tieni il ramo ribasato su `main`,
  senza commit di merge ([decisioni.md](decisioni.md)).
- **Versione di Node: 26.x ovunque, CI e locale esattamente 26.15.1.** Il
  numero preciso è in `.nvmrc` (CI e locale, `nvm use`); `package.json`
  `engines.node` resta `26.x` (Vercel usa questo campo, che vince
  sull'impostazione del progetto, anche lei su 26.x, e accetta solo la versione
  maggiore: prende da solo l'ultima 26.x, quindi 26.15.1 o più recente).
  `@types/node` segue la stessa versione maggiore. Per cambiare Node: `.nvmrc`,
  `engines`, `@types/node` nella stessa PR.
- Dal container cloud `*.vercel.app` non è raggiungibile (proxy 403): per
  leggere il sito usa lo strumento Vercel `web_fetch_vercel_url`.

## CI su ogni PR

`.github/workflows/ci.yml` gira su ogni PR verso `main` e a ogni push su `main`.
Controlli (obbligatori su `main` con il ruleset "main protection"): `Lint`, `Typecheck`
(`next typegen && tsc --noEmit`), `Test` (`npm test` con un servizio
`postgres:17` usa e getta), `Build` (`npm run build`: fuori da Vercel le
migrazioni si saltano) e `Secrets` (gitleaks su tutta la storia git).
Come lanciarli in locale: [convenzioni.md](convenzioni.md#test).

I job usano la versione di Node di `.nvmrc` (`node-version-file`).

Dependabot (`.github/dependabot.yml`): PR settimanali raggruppate per npm e
GitHub Actions; i salti maggiori di Next.js, React, TypeScript e `@types/node`
si fanno a mano (sono ignorati da Dependabot).

TypeScript è fermo su **6.0.x** (`~6.0.3`): TypeScript 7 non ha ancora l'API
JavaScript che usa `typescript-eslint` (dentro `eslint-config-next`), che
accetta solo `<6.1.0`. Vedi [aperto.md](aperto.md).

## Backup del database

Supabase Free non fa backup. `.github/workflows/backup.yml` ogni notte (02:23
UTC) esegue `supabase db dump` (ruoli, schema, dati), cifra con GPG AES-256
(il repo è pubblico: gli artifact li scarica chiunque abbia un account GitHub)
e tiene l'artifact 30 giorni. Ripristino passo per passo:
[`docs/backup-e-ripristino.md`](../backup-e-ripristino.md).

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
| `CRON_SECRET` | Vercel, **solo Production**, solo server | Segreto del cron dell'[articolo del giorno](articolo-del-giorno.md): Vercel lo manda come `Authorization: Bearer`. Senza, la route risponde 401 e l'articolo non parte |
| `MISTRAL_MODEL`, `MISTRAL_REVIEW_MODEL`, `MISTRAL_TRANSFORM_MODEL`, `MISTRAL_STT_MODEL` | facoltative | Cambiano i modelli Mistral (primo filtro, revisione assistita, trasforma in articolo, dettatura); il prezzo del nuovo modello va aggiunto in "Consumi IA" |
| `SUPABASE_SECRET_KEY` | Vercel, **solo Production**, solo server | **Obbligatoria**: è l'unico modo in cui l'app salva i controlli del primo filtro (`post_ai_checks`) e crea gli account invitati già confermati (`src/lib/supabase/admin.ts`). Presente su Production (verificato 2026-12-06) |
| `SUPABASE_DB_URL` | **Secret GitHub** (Actions) | Session pooler, solo per il backup notturno. Impostato (primo backup riuscito il 2026-12-06) |
| `BACKUP_PASSPHRASE` | **Secret GitHub** (Actions) + gestore password del proprietario | Cifra i backup. Impostato |
| `TEST_DATABASE_URL` | CI e locale | Postgres **locale** per i test del database (predefinito porta 54329) |
| `VERCEL_ENV` | messa da Vercel | Decide se girano le migrazioni |
| `NEXT_PUBLIC_SITE_URL` | facoltativa, `.env.example` | Indirizzo pubblico del sito per link condivisi, RSS, sitemap e anteprime social (es. quando arriva immoderati.it). Se manca: `https://$VERCEL_PROJECT_PRODUCTION_URL` |
| `VERCEL_PROJECT_PRODUCTION_URL` | messa da Vercel | Dominio di produzione, usato se manca `NEXT_PUBLIC_SITE_URL` |
| `GOOGLE_SITE_VERIFICATION` | facoltativa, Vercel Production | Codice del meta tag di Google Search Console (solo il valore di `content`). Serve un nuovo deploy |
| `BING_SITE_VERIFICATION` | facoltativa, Vercel Production | Codice del meta tag `msvalidate.01` di Bing Webmaster Tools. Serve un nuovo deploy |
| `SEO_BLOCCA_ADDESTRAMENTO_IA` | facoltativa | `1` chiude il sito ai crawler di solo addestramento IA in robots.txt ([seo.md](seo.md)). Serve un nuovo deploy |

Aggiungi una variabile? Aggiorna questa tabella, `.env.example` (senza valore se
segreta) e, se l'utente deve impostarla, digli dove su Vercel.
