# Lacune note e lavori aperti

Togli una riga quando è risolta (nella stessa PR).

## Da fare

- **Import WordPress**: l'importer c'è ([importazione](importazione.md)) ed è
  è stato **lanciato sul database live** (1.361 articoli pubblicati; il ramo
  `dati-import` con l'export cifrato e il segreto `EXPORT_PASSPHRASE` vanno
  cancellati se non l'hai già fatto). Resta il punto "SEO, dopo l'import".
  Il testo degli articoli va ripulito con il workflow "Pulisci testi WordPress"
  ([importazione](importazione.md#pulizia-del-testo)): finché non è lanciato, nel CRM
  si vede ancora l'HTML. Mancano ancora: commenti (non esportati), pagine,
  `_wp_old_slug`, e il sito non legge `_yoast_wpseo_metadesc`/`_yoast_wpseo_title`
  (salvati in `post_meta`) per descrizione e titolo SEO. Gli articoli importati
  non hanno `ai_check`: un vecchio `pending` o `draft` da rimandare in revisione passa dal filtro IA come gli altri.
- **Sito pubblico, pezzi mancanti**: autori e revisori non possono ancora
  scegliere categorie, tag o copertina (ci sono solo per gli articoli importati);
  l'app non aggiorna `terms.count` (il menu categorie e la sitemap usano
  `count > 0`, quindi categorie create in app non entrano in sitemap); l'HTML di WordPress non ancora pulito si mostra come
  testo semplice (`htmlToPlain`), senza immagini nel testo (la pulizia le copia); un articolo
  inesistente (`/a/<slug>` sbagliato) risponde 200 con "noindex" (il `notFound`
  avviene in streaming dopo l'invio della pagina; i percorsi sconosciuti invece
  danno 404 vero, vedi [seo.md](seo.md)).
- **SEO, dopo l'import WordPress**: leggere `permalink_structure` dal dump e
  completare `LEGACY_MAP` / le regole in `src/lib/public/legacy.ts`; usare
  `_wp_old_slug` (postmeta) per i vecchi slug; vecchie immagini
  `/wp-content/uploads/...` ancora senza redirect (404). Oltre 45.000 articoli
  servirà `generateSitemaps`. Le pagine autore non hanno ancora biografia né
  link esterni (`sameAs`): utili come segnale di fiducia.
- **Tipi del database**: lo script `npm run db:types` scrive
  `src/lib/supabase/database.types.ts`, che non esiste ancora; il codice usa tipi scritti a mano.

- **Mistral 5 Flash e Nano (anteprima, 17/12/2026)**: non ancora usati. Il primo
  filtro è passato a Large 4. Da fare: provarli con la chiave vera su 5-6
  articoli veri (primo filtro e revisione con Nano; Flash per "Trasforma" e
  articolo del giorno solo se non inventa: Mistral dichiara 54,9 di
  "non allucinazione" per Flash contro 82,4 di Nano). Il nome esatto
  (`mistral-5-flash` o `mistral-5-0-flash`) va confermato con una chiamata vera;
  non c'è un punteggio per l'italiano; prezzi e stato (anteprima) possono cambiare.
- **Trasforma in articolo, pezzi mancanti**: sul telefono l'anteprima è in
  colonna (bozza, "Da completare", appunti) invece che a schede come nei
  mockup; `newFacts` non vede i nomi a inizio frase; il prompt non è ancora
  stato provato con la chiave vera su appunti dettati reali.
- **Consumi IA, pezzi mancanti**: l'autore non vede quanto gli resta oggi
  (lo scopre solo al limite); nessun avviso all'admin vicino al tetto (si vede
  solo in "Consumi IA"); i prezzi vanno aggiornati a mano se Mistral li cambia.
- **Fonti, pezzi mancanti** (vedi [fonti.md](fonti.md)): l'elenco fonti
  guarda solo i link `http(s)`, non i nomi scritti a parole ("secondo
  esempio.it") né i domini con accenti scritti non in punycode nel testo; gli
  articoli già pubblicati con una fonte bloccata dopo non vengono segnalati;
  i link oltre i primi 30 non si controllano; il controllo dei link non si
  ripete da solo nel tempo (link che muoiono dopo la pubblicazione).
- **Prossimo passo proposto**: agente che suggerisce **fonti candidate** per
  fonti mancanti o deboli (ricerca web, l'autore sceglie; mai inserite da
  sole). Da decidere con il proprietario: motore di ricerca, costi, limiti in `ai_usage`.
- **TypeScript 7**: passare quando `typescript-eslint` lo supporta (atteso
  con TypeScript 7.1 e la sua nuova API). Allora togliere la regola `ignore`
  di `typescript` in `.github/dependabot.yml` e la tilde `~6.0.3` in `package.json`.

## Da verificare o configurare (fuori dal codice)

- `MISTRAL_API_KEY` su Production e Preview: necessaria per filtro e dettatura.
- Vecchio progetto Vercel `immoderati-crm-prova` da eliminare (lo fa il proprietario).
- SMTP proprio per Supabase Auth: non configurato (recupero password ed
  email di cambio indirizzo arrivano solo ai membri del team Supabase).
- **SEO, passi del proprietario** (vedi [seo.md](seo.md)): **in pausa** per scelta del
  proprietario finché `immoderati.it` (dominio su SiteGround) non punta a Vercel. Poi:
  `NEXT_PUBLIC_SITE_URL`, proprietà "Dominio" in Google Search Console con
  verifica DNS, invio di `sitemap.xml` e `sitemap-news.xml`, Bing importando da
  Search Console. Le variabili `*_SITE_VERIFICATION` servono solo senza DNS.
- Piano Free di Supabase: il progetto va in pausa dopo un periodo senza attività.
- **2FA**: c'è un solo admin. Se perde il telefono, il fattore si cancella dal
  pannello Supabase. Conviene un secondo admin. Codici di recupero quando
  Supabase li rende disponibili ([accesso.md](accesso.md)).

## Limiti noti

- Test non coperti: le pagine nel browser (nessun test end-to-end) e la server
  action `acceptInvite` (la parte database degli inviti è coperta).
- Anteprime delle PR: non hanno `SUPABASE_SECRET_KEY` (è solo in Production),
  quindi lì il primo filtro non può salvare i controlli e non si manda in
  revisione. Scelta voluta: la chiave segreta del database live non va nelle anteprime.
- Il primo admin si imposta a mano con SQL (`README.md`).
- "Azzera 2FA" non chiude le sessioni già aperte della persona (l'API admin di
  Supabase non lo permette senza il suo token): per un telefono rubato, la
  persona usa anche "Esci da tutti i dispositivi" o le si cambia la password.
- "Esci da tutti i dispositivi": gli altri dispositivi restano dentro fino a
  1 ora (durata dell'access token).
- **Pulizia del testo WordPress, cosa perde**: il corsivo (il testo del CRM
  conosce solo il grassetto), gli allineamenti e i colori; le immagini di siti
  diversi dal vecchio sito (circa 30) e quelle non JPEG/PNG non vengono copiate e il
  sito mostra solo la loro didascalia. Il testo del CRM non ha ancora corsivo né
  link con etichetta (`testo (indirizzo)`).
- **Articolo del giorno, da verificare dal vivo**: gli indirizzi dei feed in `src/lib/daily/config.ts` non sono stati provati da qui (rete bloccata): se una testata non risponde viene saltata, ma serve guardare il primo giro vero (`daily_articles.note`, log Vercel). Reuters non ha più feed RSS pubblici, quindi non c'è; Il Sole 24 Ore non è nella lista. Il proprietario deve impostare `CRON_SECRET` su Vercel (Production).
- **Articolo del giorno, provare Mistral 5 Flash/Nano**: quando escono dall'anteprima, confrontare Large 4 e `mistral-5-flash` sullo stesso tema (italiano, rispetto delle fonti, JSON) (i prezzi ci sono già in `ai_model_prices`). Il tetto di 900 parole è ancora spesso superato dal modello: l'avviso scatta oltre 950.
- **Articolo del giorno, rigenerazione**: dopo "Rimanda all'autore" il revisore corregge a mano la bozza (elenco "Bozze della Redazione IA" in `/articoli`). Non esiste "fai riscrivere all'IA con la mia nota".
- **Articolo del giorno, niente primo filtro automatico**: non passa da `submit_post`, quindi niente `post_ai_checks` e niente controllo link automatico; il revisore usa "Revisione assistita" e "Controlla i link". Oggi i controlli sono quelli di `validate.ts`.
- **Articolo del giorno, nessuna immagine di copertina** (le categorie e i tag invece li sceglie l'IA, vedi [categorie-e-tag.md](categorie-e-tag.md)). Gli avvisi su numeri e nomi (`newFacts`) sono approssimati.
- **Ragionamento di Large 4 fuori dall'articolo del giorno**: `defaultReasoning` manda "none" a tutti i modelli tranne Mistral 5; Large 4 lo rifiuta e si riprova senza parametro (una chiamata sprecata e ragionamento al massimo). Vale per primo filtro, revisione assistita e "Trasforma". Da provare con `low`/`medium` su testi veri e poi cambiare il predefinito.
