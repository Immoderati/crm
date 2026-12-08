"use server";

import { redirect } from "next/navigation";
import { getCurrentUser, isAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

function go(params: Record<string, string>): never {
  redirect(`/consumi-ia?${new URLSearchParams(params).toString()}`);
}

// Numero intero >= 0 (limiti) o decimale >= 0 con la virgola o il punto (euro).
function readNumber(formData: FormData, name: string, { decimals }: { decimals: boolean }) {
  const raw = String(formData.get(name) ?? "").trim().replace(",", ".");
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000) return null;
  if (!decimals && !Number.isInteger(n)) return null;
  return n;
}

async function requireAdmin() {
  const me = await getCurrentUser();
  if (!isAdmin(me)) go({ error: "Solo un amministratore può cambiare i limiti dell'IA." });
}

export async function saveLimits(formData: FormData) {
  await requireAdmin();
  const values = {
    daily_checks: readNumber(formData, "daily_checks", { decimals: false }),
    daily_reviews: readNumber(formData, "daily_reviews", { decimals: false }),
    daily_transforms: readNumber(formData, "daily_transforms", { decimals: false }),
    daily_dictation_minutes: readNumber(formData, "daily_dictation_minutes", { decimals: false }),
    monthly_cap_eur: readNumber(formData, "monthly_cap_eur", { decimals: true }),
  };
  if (Object.values(values).some((v) => v === null)) {
    go({ error: "Controlla i limiti: servono numeri da 0 in su (i limiti giornalieri senza decimali)." });
  }
  const supabase = await createClient();
  const { data, error } = await supabase.from("ai_settings").update(values).eq("id", true).select("id");
  if (error || !data?.length) go({ error: "Impossibile salvare i limiti." });
  go({ message: "Limiti salvati: valgono da subito." });
}

export async function savePrice(formData: FormData) {
  await requireAdmin();
  const model = String(formData.get("model") ?? "").trim();
  if (!model || model.length > 100) go({ error: "Scrivi il nome del modello, come nelle impostazioni di Mistral." });
  const values = {
    model,
    input_eur: readNumber(formData, "input_eur", { decimals: true }),
    output_eur: readNumber(formData, "output_eur", { decimals: true }),
    audio_minute_eur: readNumber(formData, "audio_minute_eur", { decimals: true }),
  };
  if (values.input_eur === null || values.output_eur === null || values.audio_minute_eur === null) {
    go({ error: "Controlla i prezzi: servono numeri da 0 in su (per esempio 0,70)." });
  }
  const supabase = await createClient();
  const { error } = await supabase.from("ai_model_prices").upsert(values, { onConflict: "model" });
  if (error) go({ error: "Impossibile salvare il prezzo." });
  go({ message: `Prezzo di ${model} salvato. Vale per i prossimi usi.` });
}

export async function deletePrice(formData: FormData) {
  await requireAdmin();
  const model = String(formData.get("model") ?? "").trim();
  if (model === "*") go({ error: "La riga \"altri modelli\" non si può eliminare." });
  const supabase = await createClient();
  const { data, error } = await supabase.from("ai_model_prices").delete().eq("model", model).select("model");
  if (error || !data?.length) go({ error: "Impossibile eliminare il prezzo." });
  go({ message: `Prezzo di ${model} eliminato: ora vale quello di "altri modelli".` });
}
