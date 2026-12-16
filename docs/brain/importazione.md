# Importazione dell'archivio WordPress

Ultimo aggiornamento: 2026-12-16 (primo importer; pulizia del testo).

Il vecchio sito (WordPress su Hostinger) è stato esportato in un file
`immoderati-export.jsonl.gz` (JSON Lines, una riga `{"t": tipo, "row": {...}}`):
1.609 articoli (1.361 pubblicati; l'importer salta gli altri 248), 1.329 allegati, 4.160 termini usati, 178 autori **senza email né
password**, meta SEO (Yoast) e copertine. Il file contiene anche bozze e articoli
privati (l'importer li ignora): **non va mai nel repository** (pubblico).

## Pezzi

| File | Cosa fa |
| --- | --- |
| `scripts/wp-import/parse.mjs` | Pura: legge l'export, costruisce il piano (`buildPlan`), riconosce le immagini dai byte (`sniffImage`), controlla gli indirizzi (`isOldSiteUpload`) |
| `scripts/wp-import/write.mjs` | `writePlan` scrive nel database in **una transazione**; `copyImages` copia le copertine nello Storage |
| `scripts/import-wordpress.mjs` | Riga di comando: `node scripts/import-wordpress.mjs <file o https://...> [--dry-run] [--images]` |
| `.github/workflows/import-wordpress.yml` | Lancio a mano da GitHub Actions (indirizzo https dell'export; casella "immagini") |

Variabili: `DATABASE_URL` (Session pooler; nel workflow è il segreto `SUPABASE_DB_URL`
del backup); con `--images` anche `NEXT_PUBLIC_SUPABASE_URL` e `SUPABASE_SECRET_KEY`
(nel workflow, segreto `SUPABASE_SECRET_KEY`). Test: `tests/unit/wp-import.test.ts`,
`tests/db/wp-import.test.ts`.

## Cosa viene importato, e come

- **Articoli**: tutti i `post` con id originale e slug originale. **Solo
  gli articoli pubblicati** (`publish`): bozze, `pitch` (Edit Flow), privati, in
  revisione e cestino non si importano (scelta del proprietario, 2026-12-16). Date da `*_gmt`; se
  la data GMT è `0000-00-00` si usa la data locale come ora di Roma (gli articoli senza
  data restano senza). Gli articoli *non* passano dal flusso editoriale: l'importer
  gira come superutente (`auth.uid()` nullo), che i trigger lasciano libero.
- **Autori**: tutti i 178, con `login`, nome e data; email vuota. Non sono account di
  login: un account si collega con `profiles.legacy_author_id`.
- **Termini**: tutte le categorie e i tag usati. `terms.id` = `term_taxonomy_id`,
  `wp_term_id` = `term_id` (in WordPress sono diversi). Nomi con entità HTML
  (`&amp;`) decodificati. `terms.count` ricalcolato (articoli pubblicati).
  Fuori: tassonomia `author` (Co-Authors Plus: l'autore resta `post_author`) e `post_format`.
- **Meta**: solo `_thumbnail_id`, `_yoast_wpseo_metadesc`, `_yoast_wpseo_title`.
  I due Yoast sono salvati ma **il sito non li legge ancora** (vedi [aperto](aperto.md)).
- **Allegati**: solo quelli usati come copertina, come `post_type = 'attachment'`,
  stato `inherit`, `guid` = indirizzo vecchio.
- **Ripetibile**: `on conflict do nothing` ovunque, e relazioni/meta solo per gli
  articoli scritti in quel giro. Un secondo lancio non duplica e **non sovrascrive**
  le modifiche fatte nel CRM. Alla fine `private.sync_wp_sequences()`.

## Le immagini (scelta e motivo)

Le copertine stanno sul vecchio sito, che è stato compromesso (spam, plugin
vulnerabili) e verrà spento. Perciò **non si collegano da lì per sempre**: si copiano
nel bucket pubblico `media` di Supabase Storage (`media/wp/<id>.<ext>`), e
`posts.storage_path` fa sì che il sito pubblico (`loadCovers` in
`src/lib/public/data.ts`) usi la copia. Circa 241 MB su 1 GB del piano Free.
Il vecchio sito si tratta come non fidato:

- solo `https://immoderati.it/wp-content/uploads/...`, niente porte né credenziali;
- **nessun redirect** seguito, massimo 10 MB, timeout 30 s;
- il tipo si decide dai **primi byte** (solo JPEG e PNG): GIF, WebP, SVG, HTML, PHP e il resto
  sono rifiutati anche se il nome finisce in `.jpg`;
- il file si salva con ID e estensione verificata (i nomi originali hanno accenti e
  spazi), con il tipo verificato; il bucket accetta solo JPEG e PNG.

Finché una copertina non è copiata, il sito usa ancora l'indirizzo vecchio (`guid`).
Si può fare l'import del testo prima e lanciare le immagini dopo (il secondo giro
copia solo quelle senza `storage_path`; gli errori sono elencati a fine corsa).
Le immagini dentro il testo (`<img>` in `post_content`) non sono nell'export come
file: le copia la [pulizia del testo](#pulizia-del-testo).

## Lancio sul database vero

1. L'export **non va mai in chiaro nel repository** (pubblico; contiene il nome del
   proprietario). Si usa una copia **solo dei pubblicati**, con l'autore `login` =
   `nicename`, **cifrata** (GPG AES-256): sta sul ramo temporaneo `dati-import`, non su
   `main`, in `export-pubblicati.jsonl.gz.gpg`, ed è il valore predefinito del
   workflow. La frase è nel segreto `EXPORT_PASSPHRASE`. Finito l'import: cancellare il
   ramo `dati-import` e il segreto.
2. Segreti GitHub: `SUPABASE_DB_URL` (c'è già per il backup), `SUPABASE_SECRET_KEY`
   (immagini) e `EXPORT_PASSPHRASE`.
3. Actions → "Importa archivio WordPress" → Run workflow.
4. Controllare: pagina Articoli, home pubblica, `/categoria/...`, una copertina.
Provato in locale sull'export vero (Postgres 16): 5 secondi, secondo giro senza righe nuove.

## Pulizia del testo

Ultimo aggiornamento: 2026-12-16.

L'importer copia `post_content` com'era: HTML, commenti dei blocchi
(`<!-- wp:... -->`) e codici tra parentesi quadre. Il CRM invece scrive e mostra
un testo semplice (`src/components/simple-markdown.tsx`), quindi nel CRM si vedevano
i tag; il sito pubblico li nascondeva al volo con `htmlToPlain`. La scansione del
database live (2026-12-16) ha trovato 1.332 articoli su 1.361 con HTML
(755 con blocchi dell'editor, 326 con immagini, 45 con `[caption]`, 1 con script).

| File | Cosa fa |
| --- | --- |
| `scripts/wp-clean/convert.mjs` | Pura: `wpToText` (HTML -> testo del CRM), `needsCleaning`, `imageUrls`, `rewriteImageUrls` |
| `scripts/wp-clean/images.mjs` | `copyInlineImages`: copia le immagini dei testi in `media/wp/inline/<hash>.<ext>` (stesse regole di sicurezza delle copertine) |
| `scripts/wp-clean/run.mjs` | `cleanPosts`, `cleanImages`, `undoClean` (provati in `tests/db/wp-clean.test.ts`) |
| `scripts/clean-wordpress-content.mjs` | Riga di comando: `[--dry-run] [--images] [--undo] [--only 7,12]` |
| `.github/workflows/clean-wordpress-content.yml` | Lancio a mano ("Pulisci testi WordPress"): caselle prova, immagini, solo questi ID, annulla |

Segreti e variabili come per l'importazione (`SUPABASE_DB_URL`, `SUPABASE_SECRET_KEY`).

- **Cosa fa la conversione**: paragrafi con riga vuota, `<h1-6>` come `#`..`####`,
  grassetto `**`, elenchi `-`/`1.` (anche annidati), `<blockquote>` come righe `>`,
  `<hr>` come `---`, link come `testo (indirizzo)` (solo l'indirizzo se il testo è
  già l'indirizzo), tabelle come righe `a | b`, entità decodificate. Immagini a
  riga propria `![didascalia](indirizzo)`; la didascalia di `[caption]` e
  `<figcaption>` diventa il testo dell'immagine. Tweet, embed, iframe e video
  diventano l'indirizzo su una riga (YouTube normalizzato). Si tolgono script, stili,
  moduli, contenuti nascosti (`display:none`, `id="hiddenContent"`), codici
  `[emailpetition]`, `[penci_related_posts]`, `[gallery]`, `[vc_*]`. Le parentesi
  quadre del testo (es. `[ebook]` nelle bibliografie) restano. Il corsivo e gli
  stili si perdono.
- **A capo**: senza blocchi dell'editor WordPress mostrava ogni "a capo" come
  interruzione (`wpautop`), e si fa lo stesso; con i blocchi valgono come spazi.
- **Copia di sicurezza**: prima di riscrivere un articolo il testo originale va in
  `private.post_content_originals` (schema `private`, nessun permesso per i
  ruoli dell'app; mai sovrascritta). Si riscrive solo se `content` è ancora quello
  letto (altrimenti errore "modificato durante la pulizia"). Gli articoli il cui
  testo sparirebbe del tutto non si toccano e sono elencati. `--undo` rimette
  gli originali **e cancella le modifiche fatte dopo**.
- **Ripetibile**: salta gli articoli che hanno già la copia. Il passo immagini
  (`--images`) guarda tutti i testi con `![...](https://...)`: copia solo
  `https://immoderati.it/wp-content/uploads/...` (anche quelle servite da
  `i0.wp.com/immoderati.it/...`, riportate all'originale), solo JPEG/PNG verificati dai
  byte, e cambia l'indirizzo con quello dello Storage; quelle fallite restano
  com'erano e si riprovano al lancio successivo.
- **Sito**: `SimpleMarkdown` mostra citazioni, righe e immagini, ma le immagini
  **solo se stanno nel bucket `media`** del nostro Supabase; per le altre mostra solo
  la didascalia. Anche la pagina dell'articolo nel CRM usa `SimpleMarkdown`.
- **Ordine di lancio**: 1) prova (`dry_run` acceso); 2) `only` con una ventina di ID da
  guardare nel CRM; 3) tutti, con le immagini.
