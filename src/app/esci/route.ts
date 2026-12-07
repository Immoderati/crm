import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ACTIVITY_COOKIE, signOutMessage } from "@/lib/session-policy";

// Uscita forzata (sessione troppo vecchia, admin inattivo) o normale:
// chiude la sessione su questo dispositivo e torna alla pagina di accesso.
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });

  const url = new URL("/login", request.nextUrl.origin);
  const message = signOutMessage(request.nextUrl.searchParams.get("motivo"));
  if (message) url.searchParams.set("message", message);

  const response = NextResponse.redirect(url);
  response.cookies.delete(ACTIVITY_COOKIE);
  return response;
}
