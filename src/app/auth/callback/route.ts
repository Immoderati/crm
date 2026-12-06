import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Link di conferma email: scambia il codice per una sessione.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  // Pagina a cui tornare (solo percorsi interni), es. /profilo dopo il cambio email.
  const nextParam = searchParams.get("next") ?? "";
  const next = /^\/(?![\/\\])/.test(nextParam) && !nextParam.includes("\\") ? nextParam : "/articoli";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const url = new URL(next, origin);
      if (next === "/profilo") url.searchParams.set(
          "message",
          "Conferma ricevuta. Se ti sono arrivate due email (vecchio e nuovo indirizzo), clicca il link in tutte e due.",
        );
      return NextResponse.redirect(url);
    }
  }

  const url = new URL("/login", origin);
  url.searchParams.set("error", "Link di conferma non valido o scaduto.");
  return NextResponse.redirect(url);
}
