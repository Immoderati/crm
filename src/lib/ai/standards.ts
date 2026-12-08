// ============================================================================
// STANDARD DEL PRIMO FILTRO IA
// ----------------------------------------------------------------------------
// Qui si decide quando un articolo può andare in revisione.
// Per cambiare una regola basta cambiare un numero o una frase qui sotto:
// il resto dell'app la legge da questo file.
// Ricorda: se cambi cosa vede l'autore, aggiorna anche
// docs/guida-autori-revisori.md (capitolo "Il primo filtro automatico").
// ============================================================================

export const STANDARD = {
  // Lunghezza massima del testo (titolo + sommario + testo) che l'IA controlla.
  // Oltre questo limite l'articolo non può andare in revisione: va diviso.
  // 30.000 caratteri sono circa 4.500–5.000 parole.
  maxCaratteri: 30_000,

  // Un articolo più corto di così viene fermato.
  minParole: 80,

  // Quanti errori di ortografia o grammatica (non accettati né rifiutati
  // dall'autore) sono ammessi. 0 = l'autore deve decidere su ognuno.
  maxErroriAperti: 0,

  // Le affermazioni senza fonte segnate "bloccanti" fermano l'articolo.
  // Metti false per mostrarle solo come consigli.
  fontiMancantiBloccanti: true,

  // Se l'IA non è attiva (manca la chiave) o non risponde, l'articolo può
  // partire lo stesso: il revisore vede "Controllo non eseguito".
  // Metti false per fermare gli articoli finché l'IA non torna attiva.
  inviaSeIaNonDisponibile: true,

  // Massimo di suggerimenti mostrati per controllo (i più importanti prima).
  maxSuggerimenti: 60,

  // LINEA EDITORIALE (documento scritto dall'amministratore).
  // Lunghezza massima del documento. 20.000 caratteri sono circa 5.000
  // token: viene mandato all'IA a ogni controllo, quindi conviene breve.
  lineaEditorialeMaxCaratteri: 20_000,

  // Nel primo filtro dell'autore i rilievi sulla linea editoriale sono solo
  // AVVISI: non fermano mai l'invio. Metti true per fermare l'articolo
  // finché ci sono rilievi "importanti" (l'autore deve sistemare il testo e
  // ricontrollare). Il revisore decide comunque sempre.
  lineaEditorialeBloccante: false,

  // Massimo di rilievi sulla linea editoriale per controllo.
  maxRilievi: 30,

  // FONTI DEBOLI: l'IA segnala le fonti poco solide e scrive sempre perché.
  // Sono solo avvisi: non fermano l'invio (decide il revisore).
  maxFontiDeboli: 20,

  // TRASFORMA IN ARTICOLO (modalità appunti): sotto queste parole gli
  // appunti sono troppo pochi per farne un articolo.
  trasformaMinParole: 40,

  // Massimo di segni da completare e di "fatti nuovi" mostrati in anteprima.
  trasformaMaxSegni: 30,
} as const;

// Regole che l'IA deve seguire, in italiano. Finiscono nel prompt.
export const REGOLE_ORTOGRAFIA = [
  "Segnala errori di ortografia, accenti e apostrofi (es. \"perchè\" → \"perché\", \"un pò\" → \"un po'\", \"qual'è\" → \"qual è\").",
  "Segnala errori di grammatica e sintassi: concordanze, congiuntivi, tempi verbali, frasi sconnesse o incomplete.",
  "Segnala la punteggiatura solo se cambia il senso o rende la frase difficile da leggere.",
  "Non riscrivere lo stile dell'autore. Suggerimenti di stile solo se la frase è davvero poco chiara, e sempre come \"consiglio\".",
  "Non correggere nomi propri, citazioni tra virgolette, parole straniere o termini tecnici, a meno che l'errore sia evidente.",
] as const;

export const REGOLE_FONTI = [
  "Una fonte è: un link (http...), oppure l'attribuzione esplicita a una persona, un ente, un documento, un giornale o uno studio (es. \"secondo l'Istat\", \"come ha detto il sindaco in conferenza stampa\").",
  "È BLOCCANTE un'affermazione senza fonte che contiene: numeri o statistiche, citazioni tra virgolette, accuse o fatti attribuiti a persone o enti precisi, date ed eventi specifici non noti a tutti.",
  "È un CONSIGLIO un'affermazione generica che sarebbe più forte con una fonte.",
  "Non segnalare opinioni dichiarate dell'autore, fatti notissimi o cose già attribuite nel testo.",
  "Non inventare mai una fonte e non proporre link: chiedi solo all'autore di aggiungerla.",
] as const;

// Regole di "Trasforma in articolo". Finiscono nel prompt. La più importante:
// l'IA usa SOLO quello che l'autore ha detto o scritto.
export const REGOLE_TRASFORMA = [
  "Usa SOLO il materiale degli appunti. Non aggiungere fatti, numeri, nomi, date, luoghi, citazioni, fonti o link che non ci sono.",
  "Quello che l'autore dice con dubbio (\"mi pare\", \"credo\", \"devo controllare\") resta incerto: scrivilo al condizionale e metti subito dopo il segno [da verificare: cosa controllare].",
  "Se all'argomento manca un dato importante che l'autore non ha dato, non inventarlo: scrivi il segno [manca un dato: quale].",
  "Se un'affermazione importante non ha fonte negli appunti, metti dopo la frase il segno [fonte da aggiungere: che tipo di fonte serve]. Non proporre mai una fonte precisa.",
  "Le opinioni dell'autore restano opinioni, dichiarate come tali (es. \"A mio parere\"). Non trasformarle in fatti.",
  "Tieni la voce dell'autore: le sue parole, il suo tono, le sue espressioni. Togli solo intercalari (\"allora\", \"ecco\", \"boh\"), ripetizioni e ripensamenti.",
  "Metti in ordine i ragionamenti: un attacco che dice il fatto principale, poi paragrafi brevi, uno per idea. Niente elenchi puntati, niente sottotitoli.",
  "Se l'autore non dice da dove partire, scegli tu l'ordine più chiaro per un lettore.",
  "I nomi propri si scrivono esattamente come negli appunti. I numeri si possono scrivere in cifre (\"venti\" → 20), ma non cambiarli.",
  "Le idee degli appunti che non usi vanno nella lista \"non_usato\", non spariscono in silenzio.",
] as const;
