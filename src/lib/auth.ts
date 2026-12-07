import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  ACTIVITY_HEADER,
  MFA_PATH,
  SIGN_OUT_PATH,
  adminIdleTooLong,
  hasMfa,
  parseActivity,
} from "@/lib/session-policy";

export type AppRole = "pending" | "staff" | "autore" | "revisore" | "admin";

export const ROLE_LABELS: Record<AppRole, string> = {
  pending: "In attesa",
  staff: "Solo contatti",
  autore: "Autore",
  revisore: "Revisore",
  admin: "Amministratore",
};

export type CurrentUser = {
  id: string;
  email: string | null;
  displayName: string | null;
  role: AppRole;
};

export const canWrite = (u: CurrentUser) =>
  u.role === "autore" || u.role === "revisore" || u.role === "admin";
export const canReview = (u: CurrentUser) =>
  u.role === "revisore" || u.role === "admin";
export const isAdmin = (u: CurrentUser) => u.role === "admin";

// Data Access Layer: unico punto in cui si legge l'utente corrente.
export async function getCurrentUser(): Promise<CurrentUser> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims) redirect("/login");
  // Il proxy lo controlla già; qui è una seconda difesa.
  if (!hasMfa(claims)) redirect(MFA_PATH);

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, role")
    .eq("id", claims.sub)
    .single();

  const role = (profile?.role as AppRole | undefined) ?? "pending";

  // Amministratori: si rientra dopo troppi giorni senza usare il CRM.
  // L'ultima attività la passa il proxy (valore precedente al suo aggiornamento).
  if (role === "admin" && adminIdleTooLong(parseActivity((await headers()).get(ACTIVITY_HEADER)))) {
    redirect(`${SIGN_OUT_PATH}?motivo=inattivita`);
  }

  return {
    id: claims.sub,
    email: (claims.email as string | undefined) ?? null,
    displayName: profile?.display_name ?? null,
    role,
  };
}
