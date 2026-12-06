"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const text = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");

function back(token: string, params: Record<string, string>): never {
  redirect(`/invito/${encodeURIComponent(token)}?${new URLSearchParams(params).toString()}`);
}

function signupMessage(error: { code?: string; message: string }) {
  const msg = error.message ?? "";
  if (/Invito non valido o scaduto/.test(msg)) return "Questo invito non è più valido: è scaduto o è già stato usato. Chiedi un link nuovo all'amministratore.";
  if (/altra email/.test(msg)) return "Questo invito è per un'altra email. Usa l'email a cui è destinato l'invito.";
  switch (error.code) {
    case "email_exists":
    case "user_already_exists":
      return "Questa email ha già un account. Clicca \"Accedi\" ed entra con la tua password.";
    case "weak_password":
      return "La password è troppo debole: usa almeno 8 caratteri, meglio con numeri e lettere.";
    case "email_address_invalid":
    case "validation_failed":
      return "L'email non è valida.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Troppi tentativi. Aspetta qualche minuto e riprova.";
    default:
      return "Impossibile creare l'account. Riprova; se succede ancora, avvisa chi ti ha invitato.";
  }
}

export async function acceptInvite(formData: FormData) {
  const token = text(formData.get("token"));
  const firstName = text(formData.get("first_name"));
  const lastName = text(formData.get("last_name"));
  const email = text(formData.get("email")).toLowerCase();
  const password = typeof formData.get("password") === "string" ? String(formData.get("password")) : "";

  if (!/^[0-9a-f]{64}$/.test(token)) redirect("/login?error=" + encodeURIComponent("Link d'invito non valido."));
  if (!firstName && !lastName) back(token, { error: "Scrivi almeno il nome o il cognome." });
  if (!email) back(token, { error: "Scrivi la tua email." });
  if (password.length < 8) back(token, { error: "La password deve avere almeno 8 caratteri." });

  const supabase = await createClient();
  const { data: info } = await supabase.rpc("invite_info", { p_token: token });
  const invite = Array.isArray(info) ? info[0] : null;
  if (!invite) back(token, { error: "Questo invito non è più valido: è scaduto o è già stato usato. Chiedi un link nuovo all'amministratore." });
  if (invite.invitee_email && invite.invitee_email.toLowerCase() !== email) {
    back(token, { error: "Questo invito è per un'altra email. Usa l'email a cui è destinato l'invito." });
  }

  const metadata = { invite_token: token, first_name: firstName, last_name: lastName };
  const admin = createAdminClient();

  if (admin) {
    // L'invito è già la prova che la persona è conosciuta: account confermato subito.
    const { error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: metadata,
    });
    if (error) back(token, { error: signupMessage(error) });

    const { error: loginError } = await supabase.auth.signInWithPassword({ email, password });
    if (loginError) redirect("/login?message=" + encodeURIComponent("Account creato. Entra con la tua email e la tua password."));
    redirect("/articoli");
  }

  // Senza chiave segreta: registrazione normale (con email di conferma, se attiva su Supabase).
  const origin = (await headers()).get("origin") ?? "";
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${origin}/auth/callback`, data: metadata },
  });
  if (error) back(token, { error: signupMessage(error) });
  if (data.session) redirect("/articoli");
  redirect(
    "/login?message=" +
      encodeURIComponent("Account creato. Apri l'email di conferma che ti abbiamo mandato e clicca il link, poi entra."),
  );
}
