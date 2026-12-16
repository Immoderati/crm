import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AiUsage } from "./mistral";

// Registro dei consumi e limiti dell'IA (tabella ai_usage, funzioni
// ai_usage_start / ai_usage_finish). Prima di ogni chiamata a Mistral si
// chiede il permesso al database: se un limite è raggiunto la chiamata non
// parte e l'utente legge il motivo. Scrive solo il server, con la chiave
// segreta: gli utenti non possono cancellare o falsare i propri consumi.

export type AiFeature = "controllo" | "revisione" | "dettatura" | "trasformazione" | "articolo_giornaliero";

export type UsageTicket = {
  // Da passare come onUsage alle chiamate Mistral: somma i consumi.
  meter: (u: AiUsage) => void;
  // Chiude la riga del registro con l'esito.
  finish: (ok: boolean, note?: string) => Promise<void>;
};

export type UsageGate = { ok: true; ticket: UsageTicket } | { ok: false; message: string };

export const NO_USAGE_WRITER_MESSAGE =
  "Le funzioni IA non sono configurate su questo sito (manca la chiave segreta del database). Avvisa l'amministratore.";
export const USAGE_UNAVAILABLE_MESSAGE =
  "Non riesco a controllare i limiti di consumo dell'IA. Riprova tra un minuto.";

// Somma più chiamate (es. un controllo che ne fa due) in un solo consumo.
export function addUsage(total: AiUsage, u: AiUsage): AiUsage {
  return {
    model: u.model || total.model,
    inputTokens: total.inputTokens + u.inputTokens,
    outputTokens: total.outputTokens + u.outputTokens,
    audioSeconds: total.audioSeconds + u.audioSeconds,
  };
}

// userId null = lavoro della redazione, non di una persona (articolo del giorno).
export async function startUsage(userId: string | null, feature: AiFeature, postId?: number | null): Promise<UsageGate> {
  const admin = createAdminClient();
  if (!admin) {
    console.error("[consumi-ia] SUPABASE_SECRET_KEY mancante: l'IA resta spenta");
    return { ok: false, message: NO_USAGE_WRITER_MESSAGE };
  }
  const { data, error } = await admin.rpc("ai_usage_start", {
    p_user: userId,
    p_feature: feature,
    p_post_id: postId ?? null,
  });
  const res = data as { ok?: boolean; id?: number; message?: string } | null;
  if (error || !res) {
    // Se non si possono contare i consumi, l'IA non parte (niente sorprese).
    console.error("[consumi-ia] avvio", error?.message);
    return { ok: false, message: USAGE_UNAVAILABLE_MESSAGE };
  }
  if (!res.ok || typeof res.id !== "number") {
    return { ok: false, message: res.message || USAGE_UNAVAILABLE_MESSAGE };
  }

  const id = res.id;
  let total: AiUsage = { model: "", inputTokens: 0, outputTokens: 0, audioSeconds: 0 };
  return {
    ok: true,
    ticket: {
      meter: (u) => {
        total = addUsage(total, u);
      },
      finish: async (ok, note = "") => {
        const { error: finishError } = await admin.rpc("ai_usage_finish", {
          p_id: id,
          p_ok: ok,
          p_model: total.model,
          p_input_tokens: total.inputTokens,
          p_output_tokens: total.outputTokens,
          p_audio_seconds: Math.round(total.audioSeconds * 10) / 10,
          p_note: note.slice(0, 500),
        });
        if (finishError) console.error("[consumi-ia] chiusura", finishError.message);
      },
    },
  };
}
