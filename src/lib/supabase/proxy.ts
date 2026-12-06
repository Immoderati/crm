import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabasePublishableKey, supabaseUrl } from "./env";

const PUBLIC_PATHS = ["/", "/login", "/auth", "/invito"];

// Sito pubblico per i lettori: niente sessione da aggiornare, niente login.
const PUBLIC_SITE = ["/a", "/categoria", "/tag", "/autore", "/cerca", "/feed", "/p"];
const PUBLIC_FILES = ["/sitemap.xml", "/robots.txt", "/opengraph-image"];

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
