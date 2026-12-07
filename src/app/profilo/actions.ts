"use server";

import { createClient as createPlainClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { supabasePublishableKey, supabaseUrl } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

const text = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");

function go(params: Record<string, string>): never {
  redirect(`/profilo?${new URLSearchParams(params).toString()}`);
}

// Messaggi di Supabase Auth tradotti in italiano semplice.
function authMessage(error: { code?: string; message: string }, fallback: string) {
  switch (error.code) {
    case "same_password":
      return "La nuova password è uguale a quella attuale.";
    case "weak_password":
      return "La nuova password è troppo debole: usa almeno 8 caratteri, meglio con numeri e lettere.";
    case "email_exists":
      return "Questa email è già usata da un altro account.";
    case "email_address_invalid":
      return "L'email non è valida.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Troppi tentativi. Aspetta qualche minuto e riprova.";
    default:
      return fallback;
  }
}

// Controlla la password attuale con un client a parte, senza cookie: così la
// sessione del browser resta quella verificata con il codice (2FA).
async function checkPassword(email: string | null, password: string) {
  if (!email || !password) return false;
  const probe = createPlainClient(supabaseUrl, supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error } = await probe.auth.signInWithPassword({ email, password });
  if (!error) await probe.auth.signOut({ scope: "local" });
  return !error;
}

export async function updateName(formData: FormData) {
  await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_my_profile", {
    p_first_name: text(formData.get("first_name")),
    p_last_name: text(formData.get("last_name")),
  });
  if (error) {
    go({ error: error.code === "P0001" ? error.message : "Impossibile salvare nome e cognome." });
  }
  go({ message: "Nome e cognome salvati." });
}

export async function updateEmail(formData: FormData) {
  const me = await getCurrentUser();
  const email = text(formData.get("email")).toLowerCase();
  if (!email) go({ error: "Scrivi la nuova email." });
  if (email === (me.email ?? "").toLowerCase()) go({ error: "Questa è già la tua email." });
  if (!(await checkPassword(me.email, String(formData.get("current_password") ?? "")))) {
    go({ error: "La password attuale non è corretta." });
  }

  const origin = (await headers()).get("origin") ?? "";
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser(
    { email },
    { emailRedirectTo: `${origin}/auth/callback?next=/profilo` },
  );
  if (error) go({ error: authMessage(error, "Impossibile cambiare l'email.") });

  go({
    message: `Controlla la posta: ti abbiamo scritto per confermare il cambio a ${email}. Finché non confermi, resta valida la vecchia email.`,
  });
}

export async function updatePassword(formData: FormData) {
  const me = await getCurrentUser();
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("password_confirm") ?? "");
  if (password.length < 8) go({ error: "La nuova password deve avere almeno 8 caratteri." });
  if (password !== confirm) go({ error: "Le due nuove password non sono uguali." });
  if (!(await checkPassword(me.email, String(formData.get("current_password") ?? "")))) {
    go({ error: "La password attuale non è corretta." });
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) go({ error: authMessage(error, "Impossibile cambiare la password.") });

  go({ message: "Password cambiata. Usala dal prossimo accesso." });
}

// Chiude la sessione su tutti i dispositivi (anche questo).
export async function signOutEverywhere() {
  await getCurrentUser();
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "global" });
  if (error) go({ error: "Impossibile uscire dagli altri dispositivi. Riprova." });
  redirect("/esci?motivo=ovunque");
}
