import { MistralError, mistralConfigured, mistralTranscribe } from "@/lib/ai/mistral";
import { createClient } from "@/lib/supabase/server";
import { startUsage } from "@/lib/ai/usage";

// Dettatura: riceve un pezzo di registrazione dal browser e restituisce il
// testo. L'audio non viene salvato: va solo a Mistral e poi si butta.

// Vercel accetta richieste fino a 4,5 MB: il browser manda pezzi più piccoli.
const MAX_BYTES = 4 * 1024 * 1024;
const TYPES: Record<string, string> = {
  "audio/webm": "webm",
  "video/webm": "webm",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/flac": "flac",
};

export const maxDuration = 60;

function fail(status: number, error: string) {
  return Response.json({ error }, { status });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return fail(401, "La sessione è scaduta: ricarica la pagina e accedi di nuovo.");

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).single();
  if (!["autore", "revisore", "admin"].includes(profile?.role ?? "")) {
    return fail(403, "Il tuo account non può usare la dettatura.");
  }

  if (!mistralConfigured()) {
    return fail(503, "La dettatura non è attiva: manca la chiave del servizio IA. Avvisa l'amministratore.");
  }

  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES + 64 * 1024) {
    return fail(413, "La registrazione è troppo grande. Registra pezzi più brevi.");
  }

  let file: FormDataEntryValue | null = null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return fail(400, "La registrazione non è arrivata. Riprova.");
  }
  if (!(file instanceof Blob) || file.size === 0) return fail(400, "La registrazione è vuota. Riprova.");
  if (file.size > MAX_BYTES) return fail(413, "La registrazione è troppo grande. Registra pezzi più brevi.");

  const type = file.type.split(";")[0].trim().toLowerCase();
  const ext = TYPES[type];
  if (!ext) return fail(415, "Questo browser registra in un formato che non riusciamo a leggere. Prova con Chrome, Firefox o Safari aggiornati.");

  // Limiti di consumo: minuti di dettatura al giorno e tetto mensile.
  const gate = await startUsage(userId, "dettatura");
  if (!gate.ok) return fail(429, gate.message);

  try {
    const text = await mistralTranscribe(file, `dettatura.${ext}`, { onUsage: gate.ticket.meter });
    await gate.ticket.finish(true);
    return Response.json({ text });
  } catch (e) {
    const err = e instanceof MistralError ? e : new MistralError("Errore imprevisto.", String(e));
    console.error("[dettatura]", err.message, err.detail);
    await gate.ticket.finish(false, `${err.message} ${err.detail}`);
    return fail(502, `${err.message} Riprova tra un minuto.`);
  }
}
