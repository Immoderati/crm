# Glossario

| Parola | Significato |
| --- | --- |
| Redazione | Tutti gli account che scrivono o revisionano |
| Autore | Ruolo `autore`: scrive bozze e le manda in revisione |
| Revisore | Ruolo `revisore`: approva o rimanda gli articoli **degli altri**; può anche scrivere |
| Admin / Amministratore | Ruolo `admin`: tutto, inviti, ruoli, linea editoriale; può approvare anche i propri |
| Staff / "Solo contatti" | Ruolo `staff`: vede solo la rubrica |
| In attesa | Ruolo `pending`: account senza invito, non vede nulla |
| Bozza / In revisione / Pubblicato | `posts.status` = `draft` / `pending` / `publish` |
| Manda in revisione | Pulsante che esegue filtro e `submit_post` |
| Rimanda all'autore | `request_changes`: torna in bozza con nota obbligatoria |
| Primo filtro / controllo automatico | Controllo IA dell'autore, tabella `post_ai_checks` |
| Verdetto | `pass`, `fail`, `unavailable` (manca la chiave o limite di consumo raggiunto), `error` (Mistral non risponde) |
| Suggerimento | Correzione proposta; `errore` blocca finché l'autore non decide, `consiglio` no |
| Fonte mancante | Affermazione senza fonte (`source_gaps`); `bloccante` o `consiglio` |
| Aggiungi link | Casella sotto una fonte mancante dove l'autore incolla l'URL |
| Impronta (`content_hash`) | md5 di titolo + sommario + testo: lega un controllo a una versione del testo |
| Consumi IA | Pagina admin `/consumi-ia` e tabella `ai_usage`: ogni uso dell'IA con token e costo stimato |
| Limite giornaliero / tetto mensile | Limiti per persona (controlli, revisioni, trasformazioni, minuti di dettatura) e spesa massima del mese per tutta la redazione (`ai_settings`) |
| Elenco fonti | Pagina `/fonti`, tabella `source_domains`: domini `blocca` (non si pubblica) o `segnala` (avviso), con motivo dell'admin |
| Controllo dei link | Apertura automatica (senza IA) dei link delle fonti, tabella `post_link_checks`; esiti `ok`/`broken`/`unreachable`/`uncertain`/`refused` |
| Fonte debole | Fonte presente ma poco solida, segnalata dall'IA con tipo e motivo (`weak_sources`) |
| Linea editoriale | Documento dell'admin con le regole della testata, tabella `editorial_guidelines` |
| Revisione assistita | Report IA per il revisore, tabella `post_ai_reviews` |
| Detta | Dettatura vocale nell'editor (Voxtral) |
| Trasforma in articolo / modalità appunti | L'IA fa una prima bozza dagli appunti dell'autore, solo su sua richiesta e con anteprima (`post_transforms`) |
| Segni da completare | `[da verificare: …]`, `[manca un dato: …]`, `[fonte da aggiungere: …]` lasciati dalla trasformazione: fermano l'invio in revisione |
| Invito | Link `/invito/<codice>` valido 48 ore, uso singolo |
| Autore storico | Riga di `authors` importata da WordPress (`wp_users`), non un account |
| Standard | Costante `STANDARD` in `src/lib/ai/standards.ts` |
| Brain | Questa cartella `docs/brain/` |
