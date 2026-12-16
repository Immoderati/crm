// Regole di robots.txt: chi può leggere il sito pubblico.
// Funzione pura (provata in tests/unit/seo.test.ts); src/app/robots.ts la usa.
//
// Scelta predefinita (vedi docs/brain/seo.md): tutti i motori, compresi quelli
// che rispondono con l'IA e citano le fonti, possono leggere il sito pubblico.
// I crawler che raccolgono testi SOLO per addestrare modelli si possono
// escludere con la variabile SEO_BLOCCA_ADDESTRAMENTO_IA=1 (poi nuovo deploy).

import type { MetadataRoute } from "next";

// L'area redazione e le pagine senza valore per i motori: mai indicizzate.
export const PRIVATE_PATHS = [
  "/articoli",
  "/archivio",
  "/revisione",
  "/contatti",
  "/utenti",
  "/consumi-ia",
  "/profilo",
  "/linea-editoriale",
  "/invito",
  "/login",
  "/auth",
  "/api",
  "/cerca", // risultati di ricerca interna: Google chiede di non farli indicizzare
];

// Motori di risposta IA e ricerca IA: portano lettori e citano la pagina.
// Restano ammessi (nessun gruppo dedicato: valgono le regole per "*").
export const AI_ANSWER_CRAWLERS = [
  "OAI-SearchBot", // ricerca di ChatGPT
  "ChatGPT-User", // pagina aperta da ChatGPT su richiesta di un utente
  "Claude-SearchBot", // ricerca di Claude
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
];

// Raccolta di testi per addestrare modelli: non porta lettori diretti.
// Google-Extended e Applebot-Extended non sono crawler ma "gettoni": dicono a
// Google e Apple se possono usare le pagine per i loro modelli. Attenzione:
// Google-Extended vale anche per le risposte "con fonti" dei prodotti Google
// diversi dalla ricerca (es. l'app Gemini); non tocca Google Search, il
// posizionamento né le AI Overviews (quelle si regolano in Search Console).
export const AI_TRAINING_CRAWLERS = [
  "GPTBot",
  "ClaudeBot",
  "Google-Extended",
  "Applebot-Extended",
  "meta-externalagent",
  "CCBot",
  "Bytespider",
];

export function robotsConfig({
  sitemaps,
  blockAiTraining = false,
}: {
  sitemaps: string[];
  blockAiTraining?: boolean;
}): MetadataRoute.Robots {
  const rules: Exclude<MetadataRoute.Robots["rules"], { userAgent?: string | string[] }> = [
    { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS },
  ];
  if (blockAiTraining) {
    // Un crawler segue SOLO il gruppo più specifico che lo nomina: qui tutto
    // il sito è chiuso, quindi non serve ripetere l'elenco privato.
    rules.push({ userAgent: AI_TRAINING_CRAWLERS, disallow: "/" });
  }
  return { rules, sitemap: sitemaps };
}

export function isTruthy(value: string | undefined) {
  return ["1", "true", "si", "sì", "yes"].includes((value ?? "").trim().toLowerCase());
}
