# IA: primo filtro, revisione assistita, dettatura

Fornitore: **Mistral** (scelta di Saul, non Claude). Tutte le chiamate sono lato
server in `src/lib/ai/mistral.ts`; la chiave non arriva mai al browser.
**Principio fisso**: l'IA segnala e propone, non decide e **non inventa mai
fonti**; le correzioni entrano nel testo solo se l'autore le accetta; decide
sempre il revisore umano.

## File

| File | Cosa fa |
| --- | --- |
| `src/lib/ai/standards.ts` | **Le regole del gioco**: soglie (`STANDARD`) e regole del prompt (`REGOLE_ORTOGRAFIA`, `REGOLE_FONTI`). Per cambiare quando un articolo passa, si cambia qui |
| `src/lib/ai/mistral.ts` | `mistralJson` (chat con `response_format` JSON schema rigido, temperature 0.1, timeout 50 s) e `mistralTranscribe` (audio) |
| `src/lib/ai/check.ts` | Primo filtro: prompt, `runCheck` (non lancia mai: in caso di problemi restituisce `unavailable` o `error`), `evaluate` (ricalcola il verdetto dalle scelte dell'autore), `applySuggestions`, `insertSourceLinks` |
| `src/lib/ai/review.ts` | Revisione assistita del revisore: `runAssistedReview` |
| `src/lib/ai/guidelines.ts` | Carica la linea editoriale attiva e la mette nel messaggio di sistema (prima parte stabile del prompt, utile per la cache) |
| `src/lib/ai/types.ts` | Tipi dei risultati (suggerimenti, fonti mancanti, rilievi, decisioni) |
| `src/app/articoli/actions.ts` | Orchestrazione: `checkWithAi`, `submitForReview`, `submitWithoutAi`, `applyAccepted`, `addSourceLinks`, `assistedReview` |
| `src/app/api/trascrivi/route.ts` + `src/components/dictation.tsx` | Dettatura "Detta" |

## Primo filtro (autore)

1. "Controlla" o "Manda in revisione" salvano la bozza; se non c'è un controllo
   sul testo attuale (o l'ultimo è `error`, o prima mancava la chiave) ne parte
   uno nuovo, salvato in `post_ai_checks` **dal server con la chiave segreta**
   (`checksWriter`; senza `SUPABASE_SECRET_KEY` l'autore vede "Il controllo
   automatico non è configurato su questo sito…").
2. Il modello restituisce suggerimenti (`errore`/`consiglio`), fonti mancanti
   (`bloccante`/`consiglio`) e, se c'è la linea editoriale, rilievi (solo avvisi,
   `lineaEditorialeBloccante: false`).
3. L'autore accetta/rifiuta ogni correzione e può incollare un link sotto ogni
   fonte mancante ("Aggiungi link": il link va nel testo dopo la frase e in
   `source_links`; la segnalazione diventa `source_added`).
4. `evaluate` ricalcola il verdetto lato server (anche le scelte dell'autore le salva il server); `submit_post` nel database accetta solo un
   controllo non `fail` sul testo attuale ([dati.md](dati.md#invio-in-revisione-gate)).

Valori attuali in `STANDARD`: max 30.000 caratteri, min 80 parole, 0 errori
senza decisione, fonti mancanti bloccanti, invio consentito se l'IA è spenta o
non risponde (il revisore lo vede), linea editoriale max 20.000 caratteri.

## Revisione assistita (revisore)

Solo su articoli `pending` di altri. Salvata in `post_ai_reviews` con
`guidelines_version_id`: violazioni della linea editoriale con citazione esatta
della regola, punti da verificare, fonti deboli. È solo un aiuto.

## Dettatura

`POST /api/trascrivi`: solo chi scrive, pezzi di audio fino a 4 MB (limite
Vercel 4,5 MB), max 3 minuti per registrazione, lingua `it`. L'audio non viene
salvato. Modello `voxtral-mini-transcribe-3`.

## Variabili

`MISTRAL_API_KEY` (senza: filtro "non attivo", dettatura spenta, l'invio funziona
lo stesso), `MISTRAL_MODEL` (predefinito `mistral-medium-latest`),
`MISTRAL_STT_MODEL`. Vedi [deploy.md](deploy.md#variabili-dambiente).

Se cambi cosa vede l'autore o il revisore, aggiorna anche la guida utenti
(capitoli 6.4 e 6.7 di `docs/guida-autori-revisori.md`).
