# Lacune note e lavori aperti

Togli una riga quando è risolta (nella stessa PR).

## Da fare

- **Import WordPress** dal vecchio sito Hostinger: rimandato finché non c'è il
  dump. Media da caricare in Supabase Storage (`posts.storage_path`), poi
  `private.sync_wp_sequences()`.
- **Sito pubblico degli articoli**: oggi la piattaforma è solo per la redazione.
- **Test automatici e CI**: non ci sono ancora (né `npm test` né workflow GitHub).
- **Tipi del database**: lo script `npm run db:types` scrive
  `src/lib/supabase/database.types.ts`, che non esiste ancora; il codice usa tipi scritti a mano.

## Da verificare o configurare (fuori dal codice)

- `SUPABASE_SECRET_KEY` su Vercel Production: richiesta a Saul, non confermata.
  Senza, l'invitato si registra con il flusso normale di Supabase (che può
  chiedere una email di conferma che non arriva).
- `MISTRAL_API_KEY` su Production e Preview: necessaria per filtro e dettatura.
- Vecchio progetto Vercel `immoderati-crm-prova` da eliminare (lo fa Saul).
- SMTP proprio per Supabase Auth: non configurato (recupero password ed
  email di cambio indirizzo arrivano solo ai membri del team Supabase).
- Piano Free di Supabase: il progetto va in pausa dopo un periodo senza attività.

## Limiti noti

- Il verdetto del primo filtro è scritto dall'app con i permessi dell'autore
  (`grant update (decisions, verdict, blocking_reasons)` e policy di
  inserimento su `post_ai_checks`): chi usa le API a mano potrebbe segnare un
  controllo come superato. Il revisore vede comunque testo e report; per
  chiuderlo servirebbe calcolare il verdetto in una funzione del database o
  scrivere i controlli solo lato server.
- Il primo admin si imposta a mano con SQL (`README.md`).
