# Fonti: elenco della redazione, controllo dei link, fonti deboli

Obiettivo del progetto: "tutto con le fonti". Tre strumenti, dal più
semplice (nessuna IA) al più "morbido" (IA che spiega):

| Strumento | IA? | Effetto | Dove |
| --- | --- | --- | --- |
| Elenco fonti (`source_domains`) | no | `blocca`: l'articolo non va in revisione né si pubblica; `segnala`: avviso giallo ad autore e revisore | `src/lib/sources/domains.ts`, migrazione `20261206230000_source_reliability.sql`, pagina `/fonti` |
| Controllo dei link (`post_link_checks`) | no | segnala link rotti / che non rispondono; **non blocca** | `src/lib/sources/link-check.ts`, `src/lib/sources/server.ts` |
| Fonti deboli (`weak_sources`) | sì | avviso con il **perché** scritto dall'IA; non blocca | `src/lib/ai/sources.ts` ([ia.md](ia.md)) |

## Elenco fonti

- Tabella `source_domains (domain pk, level 'blocca'|'segnala', reason, ...)`:
  legge chi scrive (`is_writer`), scrive solo l'admin; il dominio non si
  cambia (si toglie e si riaggiunge). Dettagli in [dati.md](dati.md#fonti).
- **Regola di corrispondenza** (uguale in TS e SQL, se ne cambi una cambia
  anche l'altra): si guardano solo i link `http(s)://` di sommario + testo (testo
  grezzo, quindi anche `href` dell'HTML WordPress); host in minuscolo senza
  utente, porta, punto finale e `www.`; un dominio copre i sottodomini
  (`host = d` o `host` finisce con `.d`). TS: `textLinks`, `findListed`;
  SQL: `private.text_hosts`, `private.post_listed_sources`.
- **Dove si blocca**: `submit_post` e `approve_post` chiamano
  `private.blocked_source_message` (prima del verdetto IA). L'app lo controlla
  anche prima, in `prepareCheck` con `stopIfBlocked` ("Manda in revisione"),
  per non spendere un controllo IA su un articolo che non può partire.
  "Controlla ora" invece fa il controllo lo stesso.
- **Dove si vede**: `ListedSourcesAlert` in cima a `/articoli/[id]` (rosso =
  bloccata, giallo = da segnalare), etichetta nel riquadro "Fonti" accanto al
  link, etichetta nella coda `/revisione`.
- Scelta: blocco nel database e non solo nell'app, perché una regola della
  redazione non deve dipendere dall'interfaccia ([decisioni](decisioni.md)).

## Controllo dei link

Il server apre URL scritti dagli utenti: **SSRF** è il rischio principale.
Difese in `src/lib/sources/link-check.ts` (test in `tests/unit/link-check.test.ts`):

1. solo `http`/`https`, porte 80/443, niente credenziali nel link, niente
   `localhost`, `.local`, `.internal`, nomi senza punto (`targetProblem`);
2. il nome si risolve **dentro la connessione** (`makeSafeLookup` passato come
   `lookup` a `http.request`): se anche un solo indirizzo non è pubblico
   (privati, loopback, link-local/metadati cloud, CGNAT, multicast, IPv6 ULA,
   link-local, documentazione, 6to4, Teredo, IPv4-mapped) la connessione è
   rifiutata. Così un DNS che cambia risposta non aggira il controllo;
3. redirect seguiti a mano (max 4), ognuno ricontrollato;
4. solo intestazioni: `HEAD`, e `GET` se `HEAD` dà ≥ 400; il corpo si chiude subito;
5. limiti (`LIMITI`): 30 link per articolo, 5 in parallelo, 6 s per link,
   20 s in tutto, un controllo al minuto per lo stesso testo.

Esiti: `ok`, `broken` (404/410, altri 4xx, dominio inesistente), `unreachable`
(5xx, timeout, connessione rifiutata), `uncertain` (401/403/429/451,
certificato non valido, troppi redirect: "da aprire a mano"), `refused`
(indirizzo interno o porta strana: non contattato).

Quando parte: insieme al primo filtro (`Promise.all` in `prepareCheck`) se il
testo è cambiato dall'ultimo controllo dei link; oppure con "Controlla i link"
(`checkSourceLinks`: l'autore sulla sua bozza dopo `saveDraft`, un altro
revisore sugli articoli `pending`). Salva con la chiave segreta (come
`post_ai_checks`). Non consuma IA, quindi non passa da `ai_usage`.

## Fonti deboli (IA)

Primo filtro e revisione assistita chiedono `fonti_deboli` con `tipo`
(`vaga`, `social`, `blog`, `di_parte`, `seconda_mano`, `datata`,
`non_pertinente`, `altro`) e `motivo` obbligatorio: schema e regole condivisi
in `src/lib/ai/sources.ts`. Un motivo sotto 10 caratteri diventa "L'IA non ha
spiegato il motivo: controlla tu questa fonte." Nel primo filtro sono solo
avvisi (`STANDARD.maxFontiDeboli`), salvati in `post_ai_checks.weak_sources`.
Stessa chiamata IA di prima: limiti e registro consumi invariati.

## Prossimo passo proposto (non fatto)

Agente che **suggerisce fonti candidate** per le fonti mancanti o deboli
(ricerca web, solo proposte che l'autore apre e sceglie, mai inserite da
solo). Vedi [aperto.md](aperto.md).
