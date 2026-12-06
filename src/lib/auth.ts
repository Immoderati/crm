import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type AppRole = "pending" | "staff" | "admin";

export type CurrentUser = {
  id: string;
  email: string | null;
  displayName: string | null;
  role: AppRole;
};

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
