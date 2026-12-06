import { connection } from "next/server";
import { getAllPostsForIndex } from "@/lib/public/data";
import { newsSitemapXml } from "@/lib/public/sitemaps";

// /sitemap-news.xml: sitemap di Google News (articoli degli ultimi 2 giorni).
// Si calcola a ogni richiesta (la finestra dipende dall'ora); i dati sono in cache.
export async function GET() {
  await connection();
  const posts = await getAllPostsForIndex(1000);
  return new Response(newsSitemapXml(posts, new Date()), {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=300" },
  });
}
