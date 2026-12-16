import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabasePublishableKey, supabaseUrl } from "./env";
import { isUnknownPath, legacyRedirect } from "@/lib/public/legacy";
import {
  ACTIVITY_COOKIE,
  ACTIVITY_HEADER,
  MFA_PATH,
  SIGN_OUT_PATH,
  activityNeedsRefresh,
  hasMfa,
  parseActivity,
  sessionTooOld,
  type SessionClaims,
} from "@/lib/session-policy";

// /api/cron/* si autentica da solo (CRON_SECRET), non ha sessione utente.
const PUBLIC_PATHS = ["/", "/login", "/auth", "/invito", "/api/cron", SIGN_OUT_PATH];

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

  // Ultima attività: la pagina riceve il valore *precedente* (per l'inattività
  // degli admin, controllata in getCurrentUser). L'header arriva solo dal proxy.
  const lastActivity = parseActivity(request.cookies.get(ACTIVITY_COOKIE)?.value);
  request.headers.delete(ACTIVITY_HEADER);
  if (lastActivity !== null) request.headers.set(ACTIVITY_HEADER, String(lastActivity));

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
  const user = data?.claims as (SessionClaims & Record<string, unknown>) | undefined;
  const { pathname } = request.nextUrl;

  if (isPublic(pathname)) return response;

  if (!user) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  // Durata massima della sessione (per tutti).
  if (sessionTooOld(user)) {
    return redirectKeepingCookies(new URL(`${SIGN_OUT_PATH}?motivo=scaduta`, request.url), response);
  }

  // Verifica in due passaggi obbligatoria: senza, si vede solo la pagina del codice.
  if (!hasMfa(user) && pathname !== MFA_PATH) {
    const url = new URL(MFA_PATH, request.url);
    url.searchParams.set("next", pathname + request.nextUrl.search);
    return redirectKeepingCookies(url, response);
  }

  if (activityNeedsRefresh(lastActivity)) {
    response.cookies.set(ACTIVITY_COOKIE, String(Date.now()), {
      httpOnly: true,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
      path: "/",
      maxAge: 400 * 24 * 60 * 60,
    });
  }

  return response;
}

// Redirect che non perde i cookie della sessione appena rinnovata.
function redirectKeepingCookies(url: URL, from: NextResponse) {
  const redirect = NextResponse.redirect(url);
  from.cookies.getAll().forEach((c) => redirect.cookies.set(c));
  return redirect;
}
