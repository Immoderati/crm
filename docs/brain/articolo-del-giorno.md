# Articolo del giorno (scritto dall'IA)

Ogni mattina un lavoro programmato sceglie il tema del giorno dalle notizie,
scrive **un** articolo con fonti vere e lo mette **in revisione** come bozza
della "Redazione IA". Lo pubblica solo un revisore umano (scelta del
proprietario, 2026-12-16). Codice in `src/lib/daily/`, route in
`src/app/api/cron/articolo-del-giorno/route.ts`.

## Come parte

`vercel.json` ha un cron (`30 5 * * *`, cioè le 6:30 o 7:30 in Italia; su
Hobby Vercel può ritardare fino a un'ora) che chiama
`GET /api/cron/articolo-del-giorno` con `Authorization: Bearer <CRON_SECRET>`.
Senza `CRON_SECRET` (variabile Vercel, solo Production) la route risponde 401 e
non parte niente. `/api/cron` è tra i percorsi senza sessione in
`src/lib/supabase/proxy.ts`: si autentica da sola. Per lanciarlo a mano:
`curl -H "Authorization: Bearer $CRON_SECRET" https://<sito>/api/cron/articolo-del-giorno`.
`runDailyArticle` (`run.ts`) non lancia mai errori e restituisce `ok`,
`skipped` (c'è già l'articolo di oggi, manca una chiave, tetto di spesa) o `failed`.

## I passi

| Passo | File | Note |
| --- | --- | --- |
| Linea editoriale | `linea-base.ts`, `run.ts` `systemBase` | vale la versione salvata in "Linea editoriale" (`editorial_guidelines`, letta a ogni giro). Se non c'è, si usa `LINEA_EDITORIALE_BASE` (la prima versione scelta dal proprietario). Nel codice non restano posizioni o temi: `REGOLE_SCELTA`/`REGOLE_SCRITTURA` rimandano alla linea |
| Testate e regole | `config.ts` | `FEEDS` (testate, domini ammessi, a pagamento), `TRENDS_URL`, `DAILY` (lunghezza, finestre), `REGOLE_SCELTA`, `REGOLE_SCRITTURA`. **Si cambia tutto qui** |
| Lettura | `feeds.ts`, `run.ts` | RSS/Atom e feed dei trend di Google Italia, senza librerie. Un feed che non risponde si salta |
| Notizie utili | `select.ts` | solo ultime 36 ore, solo domini della testata, niente fonti "bloccate" dell'[elenco fonti](fonti.md), senza doppioni; numerate per l'IA |
| Tema | `run.ts` `pickTopic` | Mistral Large (`MISTRAL_TRANSFORM_MODEL`), schema JSON: tema, motivo, angolo, 2-8 notizie di almeno 2 testate; evita i temi degli ultimi 10 giorni. Fino a 2 tentativi e 10.000 token di uscita: col primo giro vero (2026-12-17) 3.000 non bastavano (`finish_reason=length`, il modello grande consuma token anche per ragionare). I trend di Google sono **solo un indizio**, non una fonte |
| Fonti lette | `run.ts` `sourcePack` | testo dei paragrafi dalla pagina (max 5.000 caratteri) per le testate aperte; NYT e Haaretz (a pagamento): solo titolo e sommario del feed |
| Scrittura | `run.ts` `writeArticle` | 700-900 parole, fatti prima e "## La nostra opinione" alla fine, citazioni `(fonte: Testata, indirizzo)`. Riceve la linea editoriale attiva |
| Pulizia | `links.ts` | dopo ogni scrittura: `stripTracking` toglie `utm_*`, `at_*`, `fbclid`... dagli indirizzi (anche dei link delle notizie, già in `select.ts`); `dedupeCitations` riduce a una le citazioni identiche ripetute in un paragrafo (in fondo al paragrafo). Il prompt chiede già una citazione per paragrafo |
| Rilettura | `proofread.ts`, `run.ts` `proofread` | dopo i controlli, una chiamata col modello del primo filtro (`MISTRAL_MODEL`; l'uscita è poca, il costo è trascurabile) propone correzioni `trova → sostituisci` (parole inglesi, refusi, modi di dire sbagliati). Il codice le applica solo se sono sicure: testo che compare una volta, niente indirizzi/citazioni/parentesi, stesse cifre. Se manca tempo (< 30 s) o la chiamata fallisce si salta; poi si ricontrolla l'articolo |
| Filtro nomi | `names.ts`, `run.ts` `filterNames` | il codice segnala tutti i nomi propri non trovati nelle fonti; una chiamata IA (solo se ce ne sono) toglie quelli che non servono (Paesi, città, istituzioni, sigle correnti, altra grafia: Usa, Kiev, Bruxelles) e tiene persone, enti e luoghi poco noti. Può solo togliere avvisi; se fallisce restano tutti. I numeri restano deterministici |
| Controlli del codice | `validate.ts` | **errori** (si riprova una volta con l'elenco dei problemi, poi si rinuncia): indirizzi non tra le fonti fornite, meno di 2 testate citate, 550-2000 parole (oltre 950: avviso al revisore; l'IA sfora spesso le 900 chieste e scartarla per questo faceva perdere la giornata, 19/12: 1.401 parole), parentesi quadre, manca l'opinione. **Avvisi** per il revisore: numeri e nomi che non stanno nelle fonti (`newFacts`; i nomi poi li ripassa l'IA, vedi sotto) |
| Categorie e tag | `run.ts`, `src/lib/terms` | scelti nello stesso giro della scrittura, vedi [categorie-e-tag](categorie-e-tag.md); un errore diventa un avviso, non fa fallire l'articolo |
| Consegna | `run.ts` | `posts` con `status = pending`, autore `redazione-ia`, `post_meta._ai_generated = daily`, riga in `daily_articles` |

**Ragionamento**: Mistral Large 4 non accetta `reasoning_effort: "none"` (solo `low`, `medium`, `high`): con "none" `mistralJson` riceveva un errore, riprovava senza parametro e il modello ragionava al massimo (16-19 mila token di uscita per articolo, 4 minuti; il 20/12 la scrittura è scaduta). Tutte le chiamate dell'articolo del giorno chiedono `DAILY.ragionamento` ("low").

**Tempo**: un giro intero dura 4-5 minuti (la route ha 300 secondi). `run.ts` tiene un bilancio (`budgetTotaleMs`): il secondo tentativo di scrittura parte solo se restano almeno 60 secondi e ogni chiamata si accorcia di conseguenza.

L'articolo arriva con `status = pending` inserito dal server (`auth.uid()`
nullo: il trigger lascia fare). **Non passa da `submit_post`**: il primo
filtro (ortografia) non gira da solo, il revisore usa "Revisione assistita"
come per gli altri.

## Modelli

Scrittura e scelta del tema: Mistral Large (`MISTRAL_TRANSFORM_MODEL`). Rilettura: `MISTRAL_MODEL` (oggi Large 4 anche lui). Mistral 5 Flash/Nano: in prova, non attivi, vedi [decisioni.md](decisioni.md).

## Dati

Migrazione `20261217100000_daily_article.sql`: autore "Redazione IA" (id fisso
900000000, senza account, così l'import WordPress con ID 1, 2, … non si scontra),
tabella `daily_articles` ([dati.md](dati.md)), funzione `articolo_giornaliero`
in `ai_usage` (senza persona: conta il tetto mensile e **al massimo 5 tentativi
al giorno**), lettura di `editorial_guidelines` per `service_role`.

## Cosa vede il revisore

Nella coda ([architettura.md](architettura.md)) l'etichetta "Scritto dall'IA";
nella pagina dell'articolo il riquadro `daily-article-box.tsx` con tema,
motivo, trend collegati, **avvisi da controllare** e fonti lette (testo o solo
titolo e sommario, e se sono citate). Se il revisore chiede correzioni
l'articolo torna bozza **senza un autore umano**: revisori e admin la trovano
in `/articoli`, riquadro "Bozze della Redazione IA da correggere", la
modificano e la rimandano in revisione (RLS in [dati.md](dati.md)). Il
cambio autore non serve: resta "Redazione IA".

## Test

`tests/unit/daily-article.test.ts` (feed, scelta, controlli),
`tests/unit/daily-run.test.ts` (giro intero con database, feed e Mistral finti),
`tests/db/daily-article.test.ts` (permessi, un articolo al giorno, consumi).
