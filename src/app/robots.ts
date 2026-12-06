import type { MetadataRoute } from "next";
import { isTruthy, robotsConfig } from "@/lib/public/crawlers";
import { absolute } from "@/lib/public/site";

// Il sito pubblico si indicizza; l'area redazione no. Regole e scelte sui
// crawler IA in lib/public/crawlers.ts. Si legge al deploy: dopo aver cambiato
// SEO_BLOCCA_ADDESTRAMENTO_IA serve un nuovo deploy.
export default function robots(): MetadataRoute.Robots {
  return robotsConfig({
    sitemaps: [absolute("/sitemap.xml"), absolute("/sitemap-news.xml")],
    blockAiTraining: isTruthy(process.env.SEO_BLOCCA_ADDESTRAMENTO_IA),
  });
}
