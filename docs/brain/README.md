# Brain di Immoderati CRM

Base di conoscenza per chi lavora sul codice (persone e agenti). Serve a capire
il progetto in pochi minuti senza rileggere tutto il codice.

**Regole**: si legge **all'inizio di ogni lavoro** e si aggiorna **in ogni PR**
(vedi `AGENTS.md`). Ogni pagina descrive il codice com'è oggi su `main`; se trovi
una pagina sbagliata, correggila nella tua PR. Non è la guida per gli utenti:
quella è [`docs/guida-autori-revisori.md`](../guida-autori-revisori.md).

Ultimo aggiornamento: 2026-12-21 (articolo del giorno: ragionamento basso per Large 4, lunghezza solo come avviso; prima: articolo del giorno: solo la linea editoriale salvata, con testo di riserva; prima: avvisi sui nomi filtrati dall'IA; prima: articolo del giorno: link puliti, fonti una volta per paragrafo, rilettura lingua; prima: primo filtro su Large 4, prezzi e ragionamento per Mistral 5; prima: categorie e tag scelti nell'editor e dall'IA; prima: bozze della Redazione IA correggibili dai revisori; prima: articolo del giorno, scelta del tema più robusta; prima: articolo del giorno scritto dall'IA; prima: pulizia del testo WordPress; pagina /archivio; importer dell'archivio WordPress, export cifrato; prima: correzione risposte a pezzi dei modelli che ragionano)

## Cosa leggere per cosa

| Devo... | Leggi |
| --- | --- |
| Capire il progetto da zero | [architettura](architettura.md), poi [glossario](glossario.md) |
| Aggiungere o cambiare una pagina | [architettura](architettura.md), [convenzioni](convenzioni.md) |
| Toccare tabelle, ruoli, permessi, stati degli articoli | [dati](dati.md), [convenzioni](convenzioni.md#aggiungere-una-migrazione) |
| Lavorare sul filtro IA, sulla revisione assistita, su "Trasforma in articolo" o sulla dettatura | [ia](ia.md) |
| Consumi, costi e limiti dell'IA, pagina "Consumi IA" | [ia](ia.md#consumi-e-limiti), [dati](dati.md#consumi-ia) |
| Fonti bloccate o da segnalare, controllo dei link (SSRF), fonti deboli | [fonti](fonti.md), [dati](dati.md#fonti) |
| Login, 2FA, durata delle sessioni, uscita forzata | [accesso](accesso.md) |
| Aggiungere una variabile d'ambiente o capire un deploy fallito | [deploy](deploy.md) |
| Sapere dove stanno Supabase, Vercel, Mistral, il vecchio sito | [servizi](servizi.md) |
| Capire perché si è scelto qualcosa | [decisioni](decisioni.md) |
| Scrivere o lanciare test, capire la CI | [convenzioni](convenzioni.md#test), [deploy](deploy.md#ci-su-ogni-pr) |
| Fare o ripristinare un backup | [deploy](deploy.md#backup-del-database), `docs/backup-e-ripristino.md` |
| Sapere cosa manca o è in sospeso | [aperto](aperto.md) |
| Categorie e tag degli articoli (editor, IA, `set_post_terms`, conteggi) | [categorie-e-tag](categorie-e-tag.md), [dati](dati.md) |
| Lavorare sul sito pubblico (lettori, condivisione) | [architettura](architettura.md), [dati](dati.md) (lettori anonimi) |
| SEO, sitemap, robots, JSON-LD, crawler IA, vecchi URL WordPress | [seo](seo.md) |
| Lavorare sull'articolo quotidiano scritto dall'IA (testate, tema, controlli, cron) | [articolo-del-giorno](articolo-del-giorno.md), [ia](ia.md) |
| Importare l'archivio WordPress o ripulirne il testo (script, immagini, cosa entra) | [importazione](importazione.md), [dati](dati.md#compatibilità-wordpress), [aperto](aperto.md) |

## Pagine

- [architettura.md](architettura.md): stack, cartelle, pagine, flusso di una richiesta.
- [dati.md](dati.md): tabelle, ruoli, RLS, stati degli articoli, invio in revisione, inviti, tabelle IA.
- [accesso.md](accesso.md): login, verifica in due passaggi obbligatoria, durata delle sessioni, uscita.
- [ia.md](ia.md): primo filtro, revisione assistita, trasforma in articolo, linea editoriale, dettatura (Mistral), consumi e limiti.
- [articolo-del-giorno.md](articolo-del-giorno.md): cron giornaliero che sceglie il tema, scrive l'articolo con fonti vere e lo mette in revisione.
- [categorie-e-tag.md](categorie-e-tag.md): scelta di categorie e tag (editor, revisore, articolo del giorno), regole, conteggi.
- [fonti.md](fonti.md): elenco fonti della redazione, controllo dei link (sicurezza SSRF), fonti deboli.
- [seo.md](seo.md): canonici, sitemap, robots e crawler IA, JSON-LD, llms.txt, redirect dei vecchi URL.
- [importazione.md](importazione.md): importer del vecchio archivio WordPress (articoli, termini, autori, copertine in Storage) e pulizia del testo importato (HTML -> testo del CRM, immagini nel testo).
- [deploy.md](deploy.md): Vercel, migrazioni automatiche, variabili d'ambiente.
- [convenzioni.md](convenzioni.md): testi in italiano, design, come aggiungere pagine e migrazioni, guida utenti, PR.
- [servizi.md](servizi.md): servizi esterni e identificativi (nessun segreto).
- [decisioni.md](decisioni.md): registro datato delle decisioni.
- [aperto.md](aperto.md): lacune note e lavori aperti.
- [glossario.md](glossario.md): parole del dominio e del codice.

## Come si aggiorna

- Una pagina per argomento, corta (idealmente meno di 150 righe). Collega i file
  per percorso invece di copiarne il contenuto.
- Mai valori segreti: solo i **nomi** delle variabili e dove sono impostate.
- Decisione non ovvia? Una riga datata in [decisioni.md](decisioni.md).
- Lavoro rimandato o lacuna scoperta? Una riga in [aperto.md](aperto.md); toglila quando è risolta.
- Aggiorna la data "Ultimo aggiornamento" qui sopra.
