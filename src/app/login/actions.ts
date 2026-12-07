"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { MFA_PATH, safeNext } from "@/lib/session-policy";

function back(params: Record<string, string>): never {
  redirect(`/login?${new URLSearchParams(params).toString()}`);
}

export async function signIn(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safeNext(formData.get("next"));

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) back({ error: "Email o password non corretti.", next });

  // Secondo passaggio: il codice dell'app sul telefono (o la sua registrazione).
  redirect(`${MFA_PATH}?${new URLSearchParams({ next }).toString()}`);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
