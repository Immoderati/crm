import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseUrl } from "./env";

// Client con la chiave segreta di Supabase (SUPABASE_SECRET_KEY, solo su
// Vercel, mai nel browser). Serve solo per creare gli account degli invitati
// già confermati, senza email di conferma. Senza la chiave restituisce null.
export function createAdminClient() {
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!key) return null;
  return createClient(supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
