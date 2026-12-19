# Servizi esterni

Solo identificativi, nessun segreto. I valori delle chiavi stanno su Vercel.

| Servizio | Cosa | Identificativi |
| --- | --- | --- |
| GitHub | Codice | `Immoderati/crm`, **pubblico**, ramo di produzione `main` |
| Vercel | Hosting e deploy | team Vercel del proprietario, progetto `immoderati-crm`, regione `fra1`, URL https://immoderati-crm-six.vercel.app; anteprime dietro login Vercel. Piano Hobby |
| Supabase | Database e login | progetto `immoderati-crm`, ref `vgqjafwtuwfybpspwypw`, eu-central-1, piano Free (secondo e ultimo progetto gratuito dell'organizzazione) |
| Supabase Auth email | SMTP predefinito di Supabase | manda email solo ai membri del team Supabase, circa 2 all'ora: per questo gli account nascono da invito, senza email |
| Mistral | IA testo e voce | API `api.mistral.ai`, modelli `mistral-large-latest` (tutte le funzioni di testo) e `voxtral-mini-transcribe-3` |
| SiteGround | Dominio `immoderati.it` (registrazione e DNS) | da puntare a Vercel quando il proprietario trova il tempo; poi verifica DNS in Search Console |
| Hostinger | Vecchio sito WordPress `immoderati.it` (solo hosting) | pagato fino al 2029; export per l'import già estratto, importer in [importazione](importazione.md) |

Strumenti disponibili agli agenti: connettori Supabase (SQL, log, advisor),
Vercel (deploy, log, variabili), Hostinger. Le modifiche allo schema passano
comunque dalle migrazioni nel repository, non da SQL a mano.
