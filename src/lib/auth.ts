import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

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

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, role")
    .eq("id", claims.sub)
    .single();

  return {
    id: claims.sub,
    email: (claims.email as string | undefined) ?? null,
    displayName: profile?.display_name ?? null,
    role: (profile?.role as AppRole | undefined) ?? "pending",
  };
}
