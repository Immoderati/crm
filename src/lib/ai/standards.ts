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
