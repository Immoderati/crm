import type { NextRequest } from "next/server";
import { getPublishedSlug } from "@/lib/public/data";
import { legacySlugCandidate } from "@/lib/public/legacy";
import { notFoundHtml } from "@/lib/public/not-found-html";
import { paths } from "@/lib/public/site";

// Il proxy manda qui (riscrittura, l'URL nel browser non cambia) i percorsi che
// il sito non conosce, es. /titolo-articolo/ del vecchio WordPress. Se esiste un
// articolo con quello slug: redirect permanente 301. Altrimenti 404 vero
// (non una pagina 200 con "noindex").
export async function GET(request: NextRequest) {
  const percorso = request.nextUrl.searchParams.get("percorso") ?? "";
  const slug = legacySlugCandidate(percorso);
  const found = slug ? await getPublishedSlug(slug) : null;
  if (found) return Response.redirect(new URL(paths.post(found), request.url), 301);
  return new Response(notFoundHtml(), {
    status: 404,
    headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex" },
  });
}
