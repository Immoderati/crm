import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabasePublishableKey, supabaseUrl } from "./env";
import { isUnknownPath, legacyRedirect } from "@/lib/public/legacy";

const PUBLIC_PATHS = ["/", "/login", "/auth", "/invito"];

// Sito pubblico per i lettori: niente sessione da aggiornare, niente login.
const PUBLIC_SITE = ["/a", "/categoria", "/tag", "/autore", "/cerca", "/feed", "/p", "/vecchi-link"];
const PUBLIC_FILES = ["/sitemap.xml", "/sitemap-news.xml", "/robots.txt", "/llms.txt", "/logo.png", "/opengraph-image"];

function isPublicSite(pathname: string) {
  return (
    pathname === "/" ||
    PUBLIC_FILES.some((f) => pathname === f || pathname.startsWith(`${f}`)) ||
    PUBLIC_SITE.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  );
}

function isPublic(pathname: string) {
  return PUBLIC_PATHS.some(
    (p) => pathname === p || (p !== "/" && pathname.startsWith(`${p}/`)),
  );
}

// Aggiorna la sessione Supabase a ogni richiesta e protegge le pagine private.
export async function updateSession(request: NextRequest) {
  // Vecchi indirizzi di WordPress: redirect permanente prima di tutto il resto.
  const legacy = legacyRedirect(request.nextUrl.pathname, request.nextUrl.searchParams);
  if (legacy) return NextResponse.redirect(new URL(legacy, request.url), 301);

  // Percorso sconosciuto (es. /titolo-articolo/ del vecchio sito): lo decide
  // /vecchi-link (redirect all'articolo o 404 vero), senza passare dal login.
  if (isUnknownPath(request.nextUrl.pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/vecchi-link";
    url.search = `?percorso=${encodeURIComponent(request.nextUrl.pathname)}`;
    return NextResponse.rewrite(url);
  }

  if (isPublicSite(request.nextUrl.pathname)) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
        Object.entries(headers ?? {}).forEach(([key, value]) =>
          response.headers.set(key, value),
        );
      },
    },
  });

  // Non inserire codice tra createServerClient e getClaims.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  if (!user && !isPublic(request.nextUrl.pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }

  return response;
}
