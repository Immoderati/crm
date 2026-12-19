# Registro delle decisioni

Una riga per decisione non ovvia: data, cosa, perché. Le più recenti in fondo.

- **2026-12-06** Stack Next.js su Vercel + Supabase, nessun backend separato (né
  Rust): la logica sta in Server Actions e database. SiteGround resta inutilizzato.
- **2026-12-06** Schema compatibile WordPress con ID e slug originali: il vecchio
  archivio si importa senza trasformazioni. Dati nuovi in tabelle nuove.
- **2026-12-06** Repository reso **pubblico**: Vercel Hobby non collega repository
  privati di un'organizzazione. Conseguenza: niente segreti nel codice, mai.
- **2026-12-06** Regole nel database (RLS, trigger, RPC `security invoker`), non
  solo nell'app: chiunque usi le API con la chiave pubblica trova gli stessi limiti.
- **2026-12-06** Stati degli articoli = stati WordPress (`draft`, `pending`,
  `publish`); note del revisore in `post_reviews`.
- **2026-12-06** Migrazioni nel build di produzione (`scripts/migrate.mjs`) al
  posto dell'azione GitHub con `supabase db push`: un segreto in meno da gestire
  e il deploy si ferma se la migrazione fallisce.
- **2026-12-06** Merge con **"Rebase and merge"**, rami senza commit di merge. Non
  proporre mai "Squash and merge".
- **2026-12-06** IA con **Mistral** (non Claude), scelta del proprietario. L'IA non
  aggiunge mai fonti e non cambia il testo senza l'ok dell'autore; decide il revisore.
- **2026-12-06** Se l'IA è spenta o non risponde l'articolo può partire lo stesso
  (`inviaSeIaNonDisponibile`): la redazione non si blocca per un servizio esterno.
- **2026-12-16** Import WordPress: le copertine si **copiano** nello Storage Supabase
  (bucket `media`) invece di restare collegate al vecchio sito, che è compromesso e
  sarà spento. Il vecchio sito è non fidato: solo `immoderati.it/wp-content/uploads`,
  nessun redirect, tipo deciso dai byte (solo JPEG e PNG, per scelta del proprietario: niente GIF né WebP), massimo 10 MB.
- **2026-12-16** Import WordPress ripetibile e non distruttivo (`on conflict do nothing`):
  rilanciarlo non cancella le correzioni fatte nel CRM. **Solo gli articoli pubblicati**: bozze, `pitch` (Edit Flow), privati e in revisione
  non si importano (il proprietario non li vuole); tassonomia `author` (Co-Authors Plus) non importata.
- **2026-12-16** L'export per l'import resta fuori da `main`: solo i pubblicati, cifrato,
  su un ramo temporaneo `dati-import` da cancellare. In chiaro conterrebbe il nome del
  proprietario (regola di privacy) in un repository pubblico.
- **2026-12-16** Dopo l'import "I miei articoli" mostrava solo gli articoli del proprio
  autore (94 per il proprietario): aggiunta la pagina `/archivio` (tutti i pubblicati,
  sola lettura) invece di allargare "I miei articoli".
- **2026-12-06** "Aggiungi link" sotto ogni fonte mancante: l'autore incolla il
  link lì, senza cercare il punto nel testo.
- **2026-12-06** Linea editoriale a versioni solo aggiunte; per l'autore solo
  avvisi, serve soprattutto alla revisione assistita del revisore.
- **2026-12-06** Invio in revisione solo da `submit_post` (trigger
  `posts_submit_guard`): niente scorciatoie scrivendo sulla tabella.
- **2026-12-06** Account **solo su invito** (48 ore, uso singolo, ruolo scelto
  dall'admin, solo hash nel database). **Niente Resend né email**: l'SMTP
  predefinito di Supabase non raggiunge persone esterne e un SMTP proprio
  richiede un fornitore e un dominio verificato.
- **2026-12-06** Archivio Hostinger rimandato: si va avanti con la nuova piattaforma.
- **2026-12-06** Brain in `docs/brain/`: letto a inizio lavoro e aggiornato in
  ogni PR, per non ristudiare il codice da zero a ogni thread.
- **2026-12-06** Test del database su **Postgres semplice con un finto
  Supabase** (`tests/db/supabase-shim.sql`), non con `supabase start`: veloce,
  gira in CI con un servizio `postgres:17` e in locale con un solo container.
  Prova RLS, trigger e funzioni; non prova Auth/PostgREST veri.
- **2026-12-06** Backup con GitHub Actions + `supabase db dump`, **cifrato**
  (repo pubblico), 30 giorni: il piano Free di Supabase non ha backup e il
  Pro (25 $/mese) non è stato chiesto.
- **2026-12-06** I controlli del primo filtro li scrive **solo il server** con
  `SUPABASE_SECRET_KEY` (service_role); gli utenti solo leggono. Prima un
  autore poteva scriversi un verdetto "pass" con chiamate dirette alle API.
  Scelta rispetto a "calcolare il verdetto nel database": il risultato
  dell'IA arriva comunque dal server, quindi senza un segreto lato server un
  autore potrebbe sempre falsificarlo. Chiesto dal proprietario (PR separata).
- **2026-12-06** Sito pubblico "Social First" (PR #11): `/` diventa la prima
  pagina dei lettori, l'area redazione resta ai suoi percorsi. Articoli su
  `/a/<slug>` (corto da condividere, nessun conflitto con le pagine della
  redazione); categorie/tag/autori con i nomi italiani dei percorsi WordPress.
  Condivisione: foglio nativo sul telefono, pannello sul computer, niente
  script di terze parti né UTM. Fonti = i link nel testo dell'articolo.
  Scelte di Claude, non confermate dal proprietario.
- **2026-12-06** TypeScript resta su **6.0.x** invece di 7.0 (PR Dependabot
  #16 rompeva Lint, Typecheck, Test e Build): TypeScript 7 (in Go) non ha
  ancora un'API stabile e `typescript-eslint` 8.74 accetta solo `<6.1.0`.
  6.0 è l'ultima versione compatibile con tutta la catena (Next.js,
  ESLint, vitest). Node unico **26.x LTS** per locale, CI e Vercel (prima la
  CI usava 22 e Vercel 26); `@types/node` 26. Chiesto dal proprietario.
- **2026-12-06** SEO nell'era delle risposte IA (PR SEO): crawler IA **tutti
  ammessi** di predefinito, perché una testata piccola ha più da guadagnare a
  essere letta e citata che a proteggersi; l'addestramento si chiude con una
  variabile (`SEO_BLOCCA_ADDESTRAMENTO_IA`). `llms.txt` aggiunto anche se senza
  effetto provato (costo zero). Le fonti vanno in `citation` del NewsArticle.
  Nessuna analisi del traffico per ora (bastano Search Console e Bing). Vecchi
  URL WordPress: regole fisse nel proxy + ricerca per slug, 404 veri invece di
  mandare al login. Scelte di Claude, non confermate dal proprietario.
- **2026-12-06** Consumi e limiti dell'IA (chiesti dal proprietario tramite il
  coordinatore): registro `ai_usage` scritto solo dal server, limiti
  giornalieri **per numero** (controlli, revisioni) e **per minuti**
  (dettatura), più un **tetto mensile in euro** per tutta la redazione. Valori
  iniziali: 40 controlli, 20 revisioni, 30 minuti al giorno, 20 € al mese.
  Primo filtro bloccato da un limite = "IA non disponibile": l'autore **può
  mandare lo stesso** (il revisore lo vede), per non fermare la redazione;
  revisione assistita e dettatura invece non partono. Se non si può contare il
  consumo l'IA non parte. Prezzi per modello stimati per eccesso (dollari
  usati come euro). Scelte di Claude, non confermate dal proprietario.
- **2026-12-06** La revisione assistita usa un **modello più potente**
  (richiesta del proprietario): `mistral-large-latest` (Mistral Large, a dicembre 2026
  Large 4 a 0,70/2,10 $ per milione di token secondo fonti terze). Mistral
  Medium 3.5 (alias `mistral-medium-latest`, usato dal primo filtro) costa di
  più (1,50/7,50 $) ed è indicato da Mistral come deprecato dal 31/10/2026 in
  favore di Large 4: da rivalutare anche per il primo filtro (vedi [aperto](aperto.md)).
- **2026-12-06** Fonti più affidabili (chieste dal proprietario tramite il
  coordinatore). **Elenco fonti senza IA**: `blocca` ferma l'articolo nel
  database (`submit_post` **e** `approve_post`, perché un dominio può essere
  bloccato dopo l'invio), `segnala` è solo un avviso ben visibile; scelta di
  Claude per avere sia una regola dura sia un'attenzione morbida, motivo sempre
  scritto dall'admin. Corrispondenza per dominio e sottodomini sui soli link
  `http(s)`. Nessuna eccezione per l'admin: se il blocco è sbagliato, si toglie
  il dominio. **Link rotti non bloccano** (un sito può essere giù per un'ora,
  molti giornali rifiutano i bot): si mostrano ad autore e revisore. Difese
  SSRF con controllo dell'indirizzo dentro la connessione (`lookup`) invece di
  un controllo DNS separato. **Fonti deboli** anche nel primo filtro, nella
  stessa chiamata IA (nessun consumo in più), con motivo obbligatorio.
- **2026-12-07** Verifica in due passaggi (TOTP) **obbligatoria per tutti**,
  chiesta dal proprietario, e imposta anche nel database (policy restrittive su `aal2`),
  non solo nel proxy: con la sola password non si usano nemmeno le API.
  Niente QR come primo passo (il proprietario vuole "cliccare un link"): pulsante
  `otpauth://` che apre l'app, QR solo per chi è al computer. Niente secondo
  telefono di riserva (troppo complicato per il proprietario): recupero = "Azzera 2FA" da
  un admin. Email come secondo fattore non esiste in Supabase MFA; SMS costa.
- **2026-12-07** Scadenze di sessione fatte dall'app (Supabase Free non le ha):
  30 giorni dal login per tutti (claim `amr`), 7 giorni di inattività per gli
  admin (cookie di attività). Access token Supabase lasciato a 1 ora.
- **2026-12-07** Il repo è pubblico: il proprietario non vuole il suo nome
  visibile. Tolto da docs e brain (sostituito con "il proprietario"); regola
  fissa in `AGENTS.md` e `convenzioni.md`. Lo storico git (nome del committer
  nei commit uniti da GitHub) non è stato riscritto: richiederebbe un force-push
  su `main`. Eccezione chiesta dal proprietario: copyright "© 2026 saugion" con
  link al profilo GitHub (solo il login, nessun nome) nel piè del sito pubblico e
  nel README; anno fisso perché `cacheComponents` non permette `new Date()` nel
  prerender.
- **2026-12-08** Seconda passata al design del sito pubblico, chiesta dal
  proprietario ("moderno, funzionale, serio ma attraente"), con riferimenti da
  21st.dev (Article With Author Sidebar, Split Image Blog List, Minimal
  Two-Column Footer: solo struttura, colori e caratteri nostri). Il proprietario
  ha approvato prima una proposta grafica. Scelte: titoli serif (Newsreader) per
  un tono da giornale; i link nel testo diventano etichette numerate "dominio ⁿ"
  collegate all'elenco "Fonti" (fonti visibili senza URL lunghi nel testo);
  colonna fonti fissa a lato su computer, "N fonti" nella barra in basso su
  telefono; niente copertine finte quando manca l'immagine; cerchi dei social
  neutri nell'articolo (colori ufficiali solo nel pannello "Condividi").
- **2026-12-08** "Trasforma in articolo" (modalità appunti), chiesto dal
  proprietario: funzione **separata** dal primo filtro, che resta solo
  correzioni piccole e non cambia mai la struttura. Parte solo su scelta
  dell'autore, con anteprima a confronto; scelta del proprietario: "Usa questa
  bozza" **sostituisce** il testo (non crea un articolo nuovo), gli appunti
  restano in `post_transforms` e si rimettono con "Rimetti gli appunti".
  Mockup approvati prima del codice. Modello: Mistral Large
  (`mistral-large-latest`), scelto dopo il confronto con il listino ufficiale
  dell'8 dicembre (Large 4 0,70/2,10 $ per milione di token; Medium 3.5
  deprecato dal 31 ottobre; Small 4 e GLM 5.3 Flash più economici ma con più
  rischio di invenzioni per un compito che riscrive). I dati mancanti
  diventano segni nel testo che fermano l'invio (anche nel database), e un
  controllo senza IA segnala numeri e nomi nuovi. Limite iniziale: 10
  trasformazioni al giorno per persona (scelta di Claude, cambiabile in
  "Consumi IA").
- **2026-12-08** "Trasforma in articolo" non rispondeva in produzione: timeout
  a 50 s e risposta di `mistral-large-latest` con `content` a pezzi
  (ragionamento + testo) che il codice scartava come "vuota". Scelto di
  leggere i pezzi `text`, chiedere `reasoning_effort: "none"` (più veloce e
  meno token; con ripiego senza il parametro se il modello non lo accetta) e
  alzare i tempi (240 s trasforma, 150 s revisione assistita, `maxDuration`
  300). Alternativa scartata: cambiare modello. Non provato con la chiave
  vera da qui: va verificato con una trasformazione reale dopo il deploy.
- **2026-12-16** Articoli importati con HTML/blocchi WordPress: conversione una
  tantum in testo del CRM (non HTML), con copia dell'originale in
  `private.post_content_originals` e lancio a mano da GitHub Actions. Scelto un
  convertitore proprio (nessuna dipendenza nuova; i casi veri sono pochi e si
  provano sull'export). Alternative scartate: mostrare l'HTML al volo (il CRM e
  l'IA lavorano sul testo grezzo) e un editor ricco. Le immagini dentro il testo
  si **copiano** nello Storage (scelta del proprietario: senza immagine la
  didascalia non avrebbe senso); stesse regole di sicurezza delle copertine
  (solo immoderati.it/wp-content/uploads, JPEG/PNG verificati). Lo script di
  tracciamento nell'articolo 4303 si toglie con tutti gli altri script. Si perde
  il corsivo (il testo del CRM ha solo il grassetto): accettato.
- **2026-12-16, articolo del giorno scritto dall'IA.** Richiesto dal proprietario: un articolo al giorno sul tema del giorno, linea europeista, pro-Ucraina, liberale, crescita, ambiente e animali, senza sostenere partiti, leggibile ma completo. Scelte: (1) finisce **in revisione come bozza** e lo pubblica un revisore umano (scelta esplicita del proprietario, non la pubblicazione automatica); (2) le fonti sono feed RSS di testate scelte dal proprietario (ANSA, BBC, CNN, NYT, Haaretz, Euractiv, Politico Europe, Kyiv Independent, ISPI, Guardian ambiente), così gli indirizzi citati sono veri e il codice li controlla; (3) trend: solo Google Trends Italia (gratis); l'API di X a pagamento è esclusa (regola del 2026-12-08), e i trend sono un indizio, non una fonte; (4) cron di Vercel (Hobby: una volta al giorno) invece di GitHub Actions, perché riusa il codice dell'IA e i consumi; (5) autore "Redazione IA" senza account, ID alto e fisso per non scontrarsi con l'import WordPress; (6) NYT e Haaretz sono a pagamento: dal feed solo titolo e sommario, non si apre l'articolo.
- **2026-12-18** Node: se siamo su 26.x si porta subito alla 26.15.1 (richiesta del proprietario). `.nvmrc` = `26.15.1`; `engines` resta `26.x` perché Vercel accetta solo la versione maggiore.
- **2026-12-19, categorie e tag scelti da autori, revisori e IA.** Richiesto dal proprietario: gli articoli nuovi (anche quelli dell'IA) non avevano nessun termine. Scelte: (1) categorie solo tra le esistenti (da 1 a 3, quelle di servizio WordPress nascoste), tag esistenti o nuovi (max 8), come in WordPress `post_tag`; (2) scrittura solo tramite la funzione `set_post_terms` (security definer, controlla chi è l'autore/revisore), senza aprire `terms`/`post_terms` in scrittura agli utenti; (3) l'IA sceglie nello stesso giro che scrive l'articolo (nessuna chiamata in più), vede l'elenco delle categorie e i 150 tag più usati; un errore non butta l'articolo; (4) i due articoli IA già pubblicati (32517, 32518) hanno avuto categorie e tag assegnati a mano con SQL, sulla base del contenuto. Scartato: creare categorie nuove dall'editor (sfascerebbero il menu).
- **2026-12-19, qualità dell'articolo del giorno e modelli Mistral 5.** Richiesto dal proprietario dopo l'articolo 32518 (link con `utm_*`/`at_*`, stessa fonte dopo ogni frase, "concluded", "getto la spugna"). Scelte: pulizia dei link e citazioni una volta per paragrafo fatte dal codice (oltre che chieste nel prompt); rilettura IA con correzioni puntuali applicate solo se sicure; nomi comuni senza avviso; avviso oltre 950 parole. Modelli: nessuna novità, vale la decisione qui sotto (Large 4 per scrivere; Mistral 5 in prova). La rilettura usa `MISTRAL_MODEL` (Large 4).
- **2026-12-19, bozze della Redazione IA modificabili dai revisori.** Il proprietario, rimandata indietro una bozza dell'IA, non la trovava in "I miei articoli" (solo le proprie). Scelta: un revisore/admin legge, modifica e rimanda in revisione le bozze con `daily_articles` e autore senza account (nuove funzioni `is_ai_draft`/`is_ai_post`, RLS e trigger), mostrate in un riquadro in `/articoli`. Scartato: assegnare la bozza al revisore (cambierebbe la firma pubblica) e rigenerare con l'IA (lavoro più grande, in `aperto.md`).
- **2026-12-19, la linea editoriale dell'articolo del giorno è solo quella salvata.** Prima l'IA riceveva anche posizioni scritte nel codice (frase fissa, elenco dei temi, "europeismo, Ucraina...", "mai sostenere un partito"), che potevano contraddire la linea salvata. Ora nel codice resta solo formato, lunghezza e uso delle fonti; i valori vengono dalla pagina. Ripiego (tabella vuota o testo vuoto): `LINEA_EDITORIALE_BASE`, la prima versione salvata dal proprietario. Il divieto di sostenere partiti ora sta solo nel testo della linea ("Chi siamo").
- **2026-12-19, avvisi sui nomi decisi dall'IA, non da una lista.** Il proprietario ha giudicato troppo rozza la lista fissa `NOMI_NOTI` (Usa, Kiev...) della PR 40. Ora il codice segnala tutti i nomi non trovati e una chiamata IA (`filterNames`) tiene solo quelli da verificare; può solo togliere avvisi, nel dubbio li tiene.
- **2026-12-19, modelli Mistral: primo filtro su Large 4, Mistral 5 in prova.** Verificati Mistral 5 Flash (0,21/0,60 $ per milione di token) e Nano (0,105/0,30 $), usciti il 17/12 in anteprima, ragionamento non spegnibile, 1M di contesto. Scelte: (1) il primo filtro passa da Medium 3.5 (deprecato dal 31/10, ritiro 30/04/2027) a `mistral-large-latest`, come suggerisce Mistral e più economico; (2) revisione, "Trasforma" e articolo del giorno restano su Large 4 finché Flash/Nano non reggono una prova su testi veri; (3) il codice è pronto per Mistral 5 (livello `low`, prezzi in `ai_model_prices`) ma non attivato; (4) prezzo di Voxtral corretto a 0,0035 $/minuto dal listino ufficiale. Raccomandazione di Claude, "Vai" del proprietario.
