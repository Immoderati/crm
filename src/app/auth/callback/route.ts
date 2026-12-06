import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Link di conferma email: scambia il codice per una sessione.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}/articoli`);
  }

  const url = new URL("/login", origin);
  url.searchParams.set("error", "Link di conferma non valido o scaduto.");
  return NextResponse.redirect(url);
}
