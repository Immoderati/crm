// ============================================================================
// ARTICOLO DEL GIORNO: scelte della redazione
// ----------------------------------------------------------------------------
// Qui si cambiano le testate lette ogni mattina, la lunghezza dell'articolo e
// le regole date all'IA. Il resto del codice legge solo questo file.
// ============================================================================

export type FeedConfig = {
  // Nome che l'IA scrive nelle citazioni, es. "(fonte: BBC News, https://...)".
  name: string;
  url: string;
  // Domini dei link di questa testata: una notizia che punta altrove si scarta
  // (difesa: il feed non può farci aprire indirizzi qualsiasi).
  hosts: string[];
  // Testate a pagamento: dal feed si legge solo titolo e sommario, quindi non
  // si apre l'articolo e l'IA le usa per capire cosa succede e per citarle.
  paywalled?: boolean;
};

// Reuters non ha più feed RSS pubblici: non si può leggere così.
export const FEEDS: FeedConfig[] = [
  { name: "ANSA Mondo", url: "https://www.ansa.it/sito/notizie/mondo/mondo_rss.xml", hosts: ["ansa.it"] },
  { name: "ANSA Politica", url: "https://www.ansa.it/sito/notizie/politica/politica_rss.xml", hosts: ["ansa.it"] },
  { name: "ANSA Economia", url: "https://www.ansa.it/sito/notizie/economia/economia_rss.xml", hosts: ["ansa.it"] },
  { name: "BBC News", url: "https://feeds.bbci.co.uk/news/world/europe/rss.xml", hosts: ["bbc.co.uk", "bbc.com"] },
  { name: "BBC News", url: "https://feeds.bbci.co.uk/news/world/rss.xml", hosts: ["bbc.co.uk", "bbc.com"] },
  { name: "Euractiv", url: "https://www.euractiv.com/feed/", hosts: ["euractiv.com"] },
  { name: "Politico Europe", url: "https://www.politico.eu/feed/", hosts: ["politico.eu"] },
  { name: "Kyiv Independent", url: "https://kyivindependent.com/feed/", hosts: ["kyivindependent.com"] },
  { name: "ISPI", url: "https://www.ispionline.it/it/feed", hosts: ["ispionline.it"] },
  { name: "CNN", url: "http://rss.cnn.com/rss/edition_world.rss", hosts: ["cnn.com"] },
  { name: "The New York Times", url: "https://rss.nytimes.com/services/xml/rss/nyt/World.xml", hosts: ["nytimes.com"], paywalled: true },
  { name: "The New York Times", url: "https://rss.nytimes.com/services/xml/rss/nyt/Business.xml", hosts: ["nytimes.com"], paywalled: true },
  { name: "Haaretz", url: "https://www.haaretz.com/srv/haaretz-latest-headlines", hosts: ["haaretz.com"], paywalled: true },
  { name: "The Guardian Ambiente", url: "https://www.theguardian.com/environment/rss", hosts: ["theguardian.com"] },
];

// Segnale di "cosa è caldo oggi in Italia". Non è una fonte: serve solo a
// scegliere tra temi che le testate già coprono. (Scelta del proprietario:
// niente API di X a pagamento.)
export const TRENDS_URL = "https://trends.google.com/trending/rss?geo=IT";

export const DAILY = {
  // Notizie più vecchie di così non si guardano.
  maxEtaOre: 36,
  // Quante notizie si mandano all'IA per scegliere il tema.
  maxNotizieScelta: 120,
  // Quante notizie sul tema scelto si mandano all'IA per scrivere, e quanti
  // caratteri dell'articolo di ciascuna (le testate a pagamento: solo il sommario).
  maxNotizieScrittura: 8,
  maxCaratteriPerFonte: 5_000,
  // Almeno quante testate diverse devono stare dietro un tema.
  minTestate: 2,
  // Lunghezza dell'articolo (parole): sotto o sopra, l'IA riprova una volta.
  minParole: 550,
  // Oltre questa soglia si rifiuta (l'IA tende a sforare le 900 parole che le
  // si chiedono: il 2026-12-17 ha scritto 1.180 e 1.319 parole).
  maxParole: 1_400,
  // Oltre questa soglia l'articolo passa ma il revisore trova un avviso.
  avvisoParole: 950,
  // Giorni in cui un tema già trattato non si ripete.
  giorniSenzaRipetere: 10,
  // Timeout delle richieste di rete e dei due passaggi IA.
  timeoutFeedMs: 8_000,
  timeoutArticoloMs: 10_000,
  timeoutSceltaMs: 90_000,
  timeoutScritturaMs: 150_000,
  timeoutRiletturaMs: 45_000,
  // La route ha 300 secondi in tutto: il secondo tentativo di scrittura parte
  // solo se ne restano abbastanza, e il tempo di ogni chiamata si accorcia.
  budgetTotaleMs: 270_000,
  margineMs: 25_000,
} as const;

// Nomi e sigle che un articolo italiano scrive in modo corrente anche se la
// fonte (spesso in inglese o con altra grafia) li scrive diversamente: non
// danno l'avviso "nome non trovato nelle fonti". Si confrontano senza accenti
// e senza maiuscole.
export const NOMI_NOTI = [
  "Usa", "Ue", "Onu", "Nato", "Italia", "Europa", "Unione", "Europea", "Stati", "Uniti", "America", "Cina", "Russia",
  "Ucraina", "Kiev", "Kyiv", "Mosca", "Bruxelles", "Strasburgo", "Roma", "Washington", "Londra", "Parigi", "Berlino",
  "Gerusalemme", "Israele", "Gaza", "Medio", "Oriente", "Governo", "Parlamento", "Commissione", "Consiglio", "Camera", "Senato",
] as const;

// Regole per scegliere il tema. Finiscono nel prompt.
export const REGOLE_SCELTA = [
  "Scegli UN tema del giorno tra le notizie elencate, quello più importante per i lettori italiani ed europei, che almeno due testate diverse stanno coprendo.",
  "Preferisci temi su cui la linea editoriale ha qualcosa da dire: Europa e istituzioni europee, guerra in Ucraina e sicurezza europea, libertà civili ed economiche e Stato di diritto, crescita, lavoro e competitività, ambiente, clima e benessere degli animali.",
  "Se nessun tema forte rientra nella linea, scegli comunque il più importante: non forzare i collegamenti.",
  "I \"trend\" sono solo un indizio di cosa interessa oggi in Italia: non sono una fonte e un tema presente solo nei trend, senza notizie, non si sceglie.",
  "Non scegliere un tema già trattato negli ultimi giorni (elenco fornito), salvo uno sviluppo davvero nuovo: in quel caso spiegalo nel motivo.",
  "Scegli le notizie (per numero) che servono a raccontare quel tema: da 2 a 8, di testate diverse, che parlano proprio di quel fatto.",
  "Evita cronaca nera, gossip e sport, salvo che abbiano una dimensione politica o europea evidente.",
] as const;

// Regole per scrivere. Finiscono nel prompt.
export const REGOLE_SCRITTURA = [
  "Scrivi in italiano semplice e scorrevole, per lettori adulti non specialisti: frasi corte, niente gergo, ogni sigla spiegata alla prima volta.",
  "Un articolo leggibile ma completo, non un mattone: tra 700 e 900 parole (MASSIMO 900: non superarle, taglia i dettagli secondari), paragrafi di 2-4 frasi, un sottotitolo ogni 2-3 paragrafi. Spazio indicativo: apertura 80 parole, cosa è successo 250, contesto e numeri 200, cosa cambia 120, opinione 200.",
  "Struttura: 1) apertura con il fatto e perché conta; 2) cosa è successo; 3) contesto e numeri essenziali; 4) cosa cambia per i lettori; 5) la nostra opinione.",
  "USA SOLO i fatti presenti nelle notizie fornite. Non aggiungere numeri, nomi, date o citazioni che non ci sono. Se le fonti si contraddicono, dillo. Se un dato manca, non inventarlo e non nasconderlo: scrivi che non è noto.",
  "Le fonti si citano nel formato esatto (fonte: Nome della testata, indirizzo completo), con l'indirizzo preso ESATTAMENTE dall'elenco fornito. Non citare altri indirizzi.",
  "Cita una volta per paragrafo, in fondo al paragrafo: se più frasi si appoggiano alla stessa fonte, scrivi la citazione una sola volta, dopo l'ultima frase. Una nuova citazione dentro lo stesso paragrafo solo se arriva da un'altra testata o da un altro articolo.",
  "Scrivi tutto in italiano corretto: niente parole inglesi dove esiste un'espressione italiana naturale (anche dentro i verbi, per esempio \"ha concluso\", non \"concluded\"), e niente modi di dire usati a sproposito.",
  "Le testate segnate \"solo titolo e sommario\" si possono citare solo per quello che dicono titolo e sommario.",
  "Non copiare frasi dalle fonti: riscrivi con parole tue. Citazioni dirette brevi (al massimo una frase) solo tra virgolette e con la fonte.",
  "La parte \"La nostra opinione\" (2-3 paragrafi, titolata così) deve avere una posizione chiara, in linea con la linea editoriale (europeismo, sostegno all'Ucraina, liberalismo, crescita, rispetto dell'ambiente e degli animali), argomentata con i fatti dell'articolo e che riconosca l'obiezione più forte.",
  "Mai sostenere un partito, un candidato o una coalizione, e mai attaccarli come tali: si giudicano politiche, fatti e decisioni, anche di governi o partiti che di solito condividono la nostra linea. Niente slogan, insulti o toni da tifoseria.",
  "Distingui sempre ciò che è fatto da ciò che è opinione: i fatti stanno prima, le valutazioni solo nella parte di opinione.",
  "Non usare segni tra parentesi quadre. Il formato è Markdown semplice: sottotitoli con ## e paragrafi separati da una riga vuota. Non ripetere il titolo nel testo.",
] as const;
