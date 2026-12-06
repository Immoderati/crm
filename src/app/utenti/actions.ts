"use server";

import { redirect } from "next/navigation";
import { getCurrentUser, ROLE_LABELS, type AppRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

function go(params: Record<string, string>): never {
  redirect(`/utenti?${new URLSearchParams(params).toString()}`);
}

export async function setRole(formData: FormData) {
  const me = await getCurrentUser();
  const id = String(formData.get("id") ?? "");
  const role = String(formData.get("role") ?? "") as AppRole;

  if (!(role in ROLE_LABELS)) go({ error: "Ruolo non valido." });
  if (id === me.id) go({ error: "Non puoi cambiare il tuo ruolo." });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({ role })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) go({ error: "Impossibile cambiare il ruolo." });

  go({ message: `Ruolo aggiornato: ${ROLE_LABELS[role]}.` });
}
