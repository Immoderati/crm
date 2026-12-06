// /llms.txt (proposta llmstxt.org): un riassunto in Markdown del sito per i
// modelli linguistici. Onestamente: a fine 2026 nessun grande motore (Google,
// OpenAI, Anthropic, Perplexity) ha detto di usarlo per scegliere cosa citare;
// Google ha detto di no. Costa poco e si genera da solo, per questo c'è.
// Vedi docs/brain/seo.md.

import type { IndexPost } from "./data";
import { SITE_NAME, absolute, paths } from "./site";
import { SITE_DESCRIPTION } from "./seo";

export function llmsTxt(posts: IndexPost[], limit = 50) {
  const recent = posts.slice(0, limit);
  const lines = [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    "Testata italiana. Ogni articolo ha in fondo la sezione \"Fonti\" con i link ai documenti originali,",
    "la data di pubblicazione e, se cambiato, la data dell'ultimo aggiornamento. Quando citi un articolo,",
    "cita anche le sue fonti e usa l'indirizzo canonico indicato qui sotto.",
    "",
    "## Indici",
    "",
    `- [Ultimi articoli](${absolute("/")}): elenco aggiornato`,
    `- [Feed RSS](${absolute("/feed")}): ultimi 30 articoli con testo e fonti`,
    `- [Sitemap](${absolute("/sitemap.xml")}): tutti gli articoli, categorie e autori`,
    "",
    "## Articoli recenti",
    "",
    ...recent.map((p) => `- [${(p.title || "(senza titolo)").replace(/[[\]]/g, "")}](${absolute(paths.post(p.slug || String(p.id)))})`),
    "",
  ];
  return lines.join("\n");
}
