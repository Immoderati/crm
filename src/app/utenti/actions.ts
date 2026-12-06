"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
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

export type InviteState = { link?: string; name?: string; role?: string; error?: string };

const INVITE_ROLES: AppRole[] = ["autore", "revisore", "staff", "admin"];

// Crea un invito e restituisce il link da copiare (il codice non viene salvato in chiaro).
export async function createInvite(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const me = await getCurrentUser();
  if (me.role !== "admin") return { error: "Solo un amministratore può invitare." };

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const role = String(formData.get("role") ?? "") as AppRole;
  if (!name) return { error: "Scrivi il nome della persona che inviti." };
  if (!INVITE_ROLES.includes(role)) return { error: "Scegli il ruolo della persona invitata." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_create_invite", {
    p_role: role,
    p_name: name,
    p_email: email,
  });
  if (error || typeof data !== "string") {
    const known = error?.message && /^(Scrivi|Scegli|L'email|Il nome)/.test(error.message);
    return { error: known ? error!.message : "Impossibile creare l'invito." };
  }

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? "https";
  const origin = h.get("origin") ?? (host ? `${proto}://${host}` : "");
  revalidatePath("/utenti");
  return { link: `${origin}/invito/${data}`, name, role: ROLE_LABELS[role] };
}

export async function deleteInvite(formData: FormData) {
  await getCurrentUser();
  const id = String(formData.get("id") ?? "");
  const supabase = await createClient();
  const { data, error } = await supabase.from("invites").delete().eq("id", id).select("id");
  if (error || !data?.length) go({ error: "Impossibile eliminare l'invito." });
  go({ message: "Invito eliminato: il link non funziona più." });
}
