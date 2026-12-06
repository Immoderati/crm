import type { MetadataRoute } from "next";
import { absolute } from "@/lib/public/site";

// Il sito pubblico si indicizza; l'area redazione no.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/articoli",
        "/revisione",
        "/contatti",
        "/utenti",
        "/profilo",
        "/linea-editoriale",
        "/invito",
        "/login",
        "/auth",
        "/api",
        "/cerca",
      ],
    },
    sitemap: absolute("/sitemap.xml"),
  };
}
