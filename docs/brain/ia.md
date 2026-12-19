# IA: primo filtro, revisione assistita, trasforma in articolo, dettatura

Fornitore: **Mistral** (scelta del proprietario, non Claude). Tutte le chiamate sono lato
server in `src/lib/ai/mistral.ts`; la chiave non arriva mai al browser.
**Principio fisso**: l'IA segnala e propone, non decide e **non inventa mai
fonti**; le correzioni entrano nel testo solo se l'autore le accetta; decide
sempre il revisore umano.

## File

| File | Cosa fa |
| --- | --- |
| `src/lib/ai/standards.ts` | **Le regole del gioco**: soglie (`STANDARD`) e regole del prompt (`REGOLE_ORTOGRAFIA`, `REGOLE_FONTI`). Per cambiare quando un articolo passa, si cambia qui |
| `src/lib/ai/mistral.ts` | `mistralJson` (chat con `response_format` JSON schema rigido, temperature 0.1, timeout 50 s salvo `timeoutMs`, opzioni `model`, `onUsage`, `reasoning`: vedi [Modelli che ragionano](#modelli-che-ragionano)) e `mistralTranscribe` (audio); `parseUsage` legge il campo `usage` della risposta; `mistralModel` / `mistralReviewModel` / `mistralSttModel` |
| `src/lib/ai/usage.ts` | Registro dei consumi e limiti: `startUsage` (chiede al database se si può, apre la riga) e il `ticket` con `meter` (somma i token) e `finish` |
| `src/lib/ai/check.ts` | Primo filtro: prompt, `runCheck` (non lancia mai: in caso di problemi restituisce `unavailable` o `error`), `evaluate` (ricalcola il verdetto dalle scelte dell'autore), `applySuggestions`, `insertSourceLinks` |
| `src/lib/ai/review.ts` | Revisione assistita del revisore: `runAssistedReview` |
| `src/lib/ai/guidelines.ts` | Carica la linea editoriale attiva e la mette nel messaggio di sistema (prima parte stabile del prompt, utile per la cache) |
| `src/lib/ai/sources.ts` | Fonti deboli: schema JSON, regole del prompt, `normalizeWeakSources` (motivo sempre presente), condivisi da primo filtro e revisione assistita ([fonti.md](fonti.md)) |
| `src/lib/ai/types.ts` | Tipi dei risultati (suggerimenti, fonti mancanti, rilievi, decisioni) |
| `src/app/articoli/actions.ts` | Orchestrazione: `checkWithAi`, `submitForReview`, `submitWithoutAi`, `applyAccepted`, `addSourceLinks`, `assistedReview` |
| `src/app/api/trascrivi/route.ts` + `src/components/dictation.tsx` | Dettatura "Detta" |
| `src/lib/ai/transform.ts` | "Trasforma in articolo": prompt, schema, `runTransform` (non lancia mai), `buildDraft`, `transformPrecheck` |
| `src/lib/ai/transform-text.ts` | Controlli senza IA: segni da completare (`PLACEHOLDER_RE`, `findPlaceholders`) e numeri/nomi nuovi (`newFacts`) |
| `src/app/articoli/[id]/trasforma/page.tsx` + `src/components/transform-notes.tsx` | Conferma, anteprima a confronto, riquadro appunti originali (autore e revisore) |

## Primo filtro (autore)

1. "Controlla" o "Manda in revisione" salvano la bozza; se non c'è un controllo
   sul testo attuale (o l'ultimo è `error`, o prima mancava la chiave) ne parte
   uno nuovo, salvato in `post_ai_checks` **dal server con la chiave segreta**
   (`checksWriter`; senza `SUPABASE_SECRET_KEY` l'autore vede "Il controllo
   automatico non è configurato su questo sito…").
2. Il modello restituisce suggerimenti (`errore`/`consiglio`), fonti mancanti
   (`bloccante`/`consiglio`), fonti deboli con tipo e **motivo** (solo avvisi,
   colonna `weak_sources`) e, se c'è la linea editoriale, rilievi (solo avvisi,
   `lineaEditorialeBloccante: false`).
3. L'autore accetta/rifiuta ogni correzione e può incollare un link sotto ogni
   fonte mancante ("Aggiungi link": il link va nel testo dopo la frase e in
   `source_links`; la segnalazione diventa `source_added`).
4. `evaluate` ricalcola il verdetto lato server (anche le scelte dell'autore le salva il server); `submit_post` nel database accetta solo un
   controllo non `fail` sul testo attuale ([dati.md](dati.md#invio-in-revisione-gate)).

Valori attuali in `STANDARD`: max 30.000 caratteri, min 80 parole, 0 errori
senza decisione, fonti mancanti bloccanti, invio consentito se l'IA è spenta o
non risponde (il revisore lo vede), linea editoriale max 20.000 caratteri.

## Trasforma in articolo (modalità appunti, autore)

Separato dal primo filtro, che **non riscrive mai** (scelta del proprietario).
Parte solo dal pulsante "Trasforma in articolo" accanto a "Detta"
(`openTransform` salva e apre `/articoli/[id]/trasforma`; dalla pagina nuovo
articolo `createDraftAndTransform` crea prima la bozza).

1. Conferma: lunghezza (`breve`/`normale`/`completo`), titolo e sommario
   (quelli dell'autore restano suoi), indicazione libera. `createTransform`
   controlla che sia una bozza dell'utente (`ownDraft`), passa da
   `startUsage(…, "trasformazione")`, chiama `runTransform` (modello
   `MISTRAL_TRANSFORM_MODEL`, predefinito `mistral-large-latest`, temperatura
   0.3) e salva la proposta in `post_transforms` con gli appunti e la loro
   impronta.
2. Regole del prompt in `REGOLE_TRASFORMA` (`standards.ts`): solo materiale
   dell'autore; dubbi, dati e fonti mancanti diventano segni
   `[da verificare: …]`, `[manca un dato: …]`, `[fonte da aggiungere: …]`;
   idee non usate in `non_usato`.
3. **Difesa contro le invenzioni fuori dall'IA**: `newFacts` confronta numeri
   (anche scritti in lettere, 0–100) e parole con la maiuscola a metà frase
   della bozza con gli appunti; quelli nuovi vanno in "Da completare".
   Approssimato: un nome a inizio frase non viene visto.
4. Anteprima: niente cambia finché l'autore non sceglie "Usa questa bozza"
   (`applyTransform`, rifiuta se il testo è cambiato dopo l'anteprima:
   `notes_hash`). "Scarta" e "Rifai la bozza" (nuova chiamata, la precedente
   diventa `discarded`).
5. Dopo: riquadro con gli appunti originali e "Rimetti gli appunti"
   (`revertTransform`, stato `reverted`). Il revisore vede lo stesso
   riquadro in sola lettura. I segni rimasti fermano "Manda in revisione"
   (azione server e `submit_post`).

Minimo 40 parole di appunti (`STANDARD.trasformaMinParole`), massimo
`maxCaratteri`. Test: `tests/unit/transform.test.ts`,
`tests/db/notes-to-article.test.ts`.

## Modelli che ragionano

`mistral-large-latest` (trasforma, revisione assistita) è un modello che
"ragiona": senza indicazioni spende migliaia di token di ragionamento prima di
rispondere, e `message.content` arriva come **lista di pezzi** (`type:
"thinking"` e poi `type: "text"`), non come stringa. Per questo:

- `messageText` (in `mistral.ts`) unisce solo i pezzi `text` e ignora
  `thinking`; una risposta con solo ragionamento dà "risposta incompleta"
  (`finish_reason=length`) o "risposta vuota".
- `mistralJson` manda `reasoning_effort: "none"` (opzione `reasoning`,
  predefinito `"none"`; `null` per non mandarlo). Se Mistral risponde 400/422
  con "reasoning" nel corpo, riprova una volta senza il parametro, entro lo
  stesso limite di tempo.
- Tempi: trasforma `TRANSFORM_TIMEOUT_MS` = 240 s, revisione assistita
  `REVIEW_TIMEOUT_MS` = 150 s; le pagine `/articoli/[id]/trasforma` e
  `/articoli/[id]` hanno `maxDuration = 300` (massimo di Vercel Hobby con
  Fluid compute). Il primo filtro resta a 50 s.

Test: `tests/unit/transform.test.ts` ("modelli che ragionano").

## Revisione assistita (revisore)

Usa un **modello più potente** del primo filtro (`MISTRAL_REVIEW_MODEL`,
predefinito `mistral-large-latest`; richiesta del proprietario): deve ragionare su linea
editoriale e fonti. Solo su articoli `pending` di altri. Salvata in `post_ai_reviews` con
`guidelines_version_id`: violazioni della linea editoriale con citazione esatta
della regola, punti da verificare, fonti deboli (con tipo e motivo, schema in
`src/lib/ai/sources.ts`). È solo un aiuto. Il controllo dei link e l'elenco
fonti sono fuori dall'IA: [fonti.md](fonti.md).

## Articolo del giorno

Un terzo uso dell'IA, senza persona: il cron giornaliero sceglie il tema e scrive l'articolo (stesso modello di "Trasforma", `MISTRAL_TRANSFORM_MODEL`; funzione `articolo_giornaliero` nei consumi). Il principio resta: solo fatti delle fonti fornite, indirizzi controllati dal codice, decide il revisore. Dettagli in [articolo-del-giorno.md](articolo-del-giorno.md).

## Dettatura

`POST /api/trascrivi`: solo chi scrive, pezzi di audio fino a 4 MB (limite
Vercel 4,5 MB), max 3 minuti per registrazione, lingua `it`. L'audio non viene
salvato. Modello `voxtral-mini-transcribe-3`.

## Consumi e limiti

Per evitare sorprese di spesa ogni chiamata a Mistral passa da
`src/lib/ai/usage.ts` e dal database (migrazione `20261206220000_ai_usage_limits.sql`,
tabelle in [dati.md](dati.md#consumi-ia)):

1. **Prima** della chiamata `startUsage(utente, funzione, articolo)` chiama
   `ai_usage_start` (solo `service_role`, quindi serve `SUPABASE_SECRET_KEY`).
   Il database controlla, sotto un lock, il **tetto mensile** della redazione
   (euro stimati, mese all'ora di Roma) e il **limite giornaliero della
   persona** per quella funzione (controlli, revisioni assistite,
   trasformazioni in articolo, minuti di dettatura). Se un limite è raggiunto restituisce il messaggio in italiano e
   registra la richiesta come `blocked`; altrimenti apre una riga `started`.
2. La chiamata passa `onUsage: ticket.meter`; i token si contano appena arriva
   la risposta, anche se poi non è valida.
3. **Dopo**, `ticket.finish(ok)` chiama `ai_usage_finish`: il database calcola il
   costo con il prezzo del **modello usato** (`ai_model_prices`, riga `*` per
   gli altri, volutamente cara).

I casi decisi senza IA (chiave mancante, testo troppo lungo: `precheck`,
`reviewPrecheck`) non consumano niente e non passano dai limiti. Se il
database non risponde o manca la chiave segreta l'IA **non parte** (meglio
ferma che senza conto).

Cosa vede chi ha raggiunto un limite:

- **primo filtro**: il controllo si salva come `unavailable` con motivo
  `code: "limit"` (`limitedCheck`); l'autore legge il motivo e **può mandare
  lo stesso**, il revisore vede "Controllo IA non fatto: limite di consumo";
- **revisione assistita**: non parte, il revisore legge il motivo;
- **dettatura**: risposta 429 con il motivo, mostrato sotto "Detta".

Limiti e prezzi li cambia l'admin in **Consumi IA** (`/consumi-ia`), che mostra
anche spesa del mese, per persona e ultimi 50 usi (`admin_ai_usage_report`).
Prezzi iniziali dal listino Mistral di dicembre 2026, dollari usati come euro.
I costi sono **stime**: la fattura vera è nella console Mistral.

## Variabili

`MISTRAL_API_KEY` (senza: filtro "non attivo", dettatura spenta, l'invio funziona
lo stesso), `MISTRAL_MODEL` (primo filtro, predefinito `mistral-large-latest`),
`MISTRAL_REVIEW_MODEL` (revisione assistita, predefinito `mistral-large-latest`),
`MISTRAL_TRANSFORM_MODEL` ("Trasforma in articolo", predefinito `mistral-large-latest`),
`MISTRAL_STT_MODEL`. I modelli **Mistral 5** (`mistral-5-flash`, `mistral-5-nano`, anteprima del 17/12/2026) ragionano sempre: `mistralJson` chiede `reasoning_effort: "low"` (`defaultReasoning`), perché "none" non esiste per loro. Se cambi modello, aggiungi il suo prezzo in "Consumi IA",
altrimenti vale quello di "Altri modelli". Vedi [deploy.md](deploy.md#variabili-dambiente).

Se cambi cosa vede l'autore o il revisore, aggiorna anche la guida utenti
(capitoli 6.2.2, 6.4 e 6.7 di `docs/guida-autori-revisori.md`).
