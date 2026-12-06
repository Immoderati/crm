import "server-only";

// Chiamata a Mistral (solo lato server). La chiave arriva dalla variabile
// d'ambiente MISTRAL_API_KEY impostata su Vercel: non va mai scritta nel codice.

const ENDPOINT = "https://api.mistral.ai/v1/chat/completions";
const DEFAULT_MODEL = "mistral-medium-latest";

export function mistralModel() {
  return process.env.MISTRAL_MODEL?.trim() || DEFAULT_MODEL;
}

export function mistralConfigured() {
  return Boolean(process.env.MISTRAL_API_KEY?.trim());
}

export class MistralError extends Error {
  readonly detail: string;
  constructor(message: string, detail: string) {
    super(message);
    this.detail = detail;
  }
}

type Message = { role: "system" | "user"; content: string };

// Chiede a Mistral una risposta JSON che rispetta lo schema dato.
export async function mistralJson(
  messages: Message[],
  schemaName: string,
  schema: Record<string, unknown>,
  { timeoutMs = 50_000, maxTokens = 8_000 } = {},
): Promise<unknown> {
  const key = process.env.MISTRAL_API_KEY?.trim();
  if (!key) throw new MistralError("Il controllo IA non è attivo.", "MISTRAL_API_KEY mancante");

  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: mistralModel(),
        messages,
        temperature: 0.1,
        max_tokens: maxTokens,
        response_format: {
          type: "json_schema",
          json_schema: { name: schemaName, strict: true, schema },
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (e) {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw new MistralError(
      timeout ? "Il controllo IA ci ha messo troppo." : "Il servizio IA non è raggiungibile.",
      String(e),
    );
  }

  if (!res.ok) {
    const body = (await res.text().catch(() => "")).slice(0, 500);
    const message =
      res.status === 401 || res.status === 403
        ? "La chiave del servizio IA non è valida."
        : res.status === 429
          ? "Il servizio IA è occupato (troppe richieste)."
          : "Il servizio IA ha risposto con un errore.";
    throw new MistralError(message, `HTTP ${res.status} ${body}`);
  }

  const data = (await res.json().catch(() => null)) as {
    choices?: { message?: { content?: unknown }; finish_reason?: string }[];
  } | null;
  const choice = data?.choices?.[0];
  const content = choice?.message?.content;
  if (typeof content !== "string") {
    throw new MistralError("Il servizio IA ha dato una risposta vuota.", JSON.stringify(data).slice(0, 500));
  }
  try {
    return JSON.parse(content);
  } catch {
    throw new MistralError(
      "Il servizio IA ha dato una risposta incompleta.",
      `finish_reason=${choice?.finish_reason} ${content.slice(0, 300)}`,
    );
  }
}

// ---------------------------------------------------------------------------
// Dettatura: da audio a testo (Voxtral). L'audio passa solo da qui a Mistral
// e non viene salvato da nessuna parte.
// ---------------------------------------------------------------------------

const TRANSCRIBE_ENDPOINT = "https://api.mistral.ai/v1/audio/transcriptions";
const DEFAULT_STT_MODEL = "voxtral-mini-transcribe-3";

export function mistralSttModel() {
  return process.env.MISTRAL_STT_MODEL?.trim() || DEFAULT_STT_MODEL;
}

export async function mistralTranscribe(
  audio: Blob,
  fileName: string,
  { language = "it", timeoutMs = 50_000 } = {},
): Promise<string> {
  const key = process.env.MISTRAL_API_KEY?.trim();
  if (!key) throw new MistralError("La dettatura non è attiva.", "MISTRAL_API_KEY mancante");

  const body = new FormData();
  body.append("model", mistralSttModel());
  body.append("file", audio, fileName);
  body.append("language", language);

  let res: Response;
  try {
    res = await fetch(TRANSCRIBE_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      body,
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (e) {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw new MistralError(
      timeout ? "La trascrizione ci ha messo troppo." : "Il servizio di trascrizione non è raggiungibile.",
      String(e),
    );
  }

  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 500);
    const message =
      res.status === 401 || res.status === 403
        ? "La chiave del servizio IA non è valida."
        : res.status === 429
          ? "Il servizio di trascrizione è occupato (troppe richieste)."
          : res.status === 400 || res.status === 415 || res.status === 422
            ? "Il servizio non è riuscito a leggere questa registrazione."
            : "Il servizio di trascrizione ha risposto con un errore.";
    throw new MistralError(message, `HTTP ${res.status} ${detail}`);
  }

  const data = (await res.json().catch(() => null)) as { text?: unknown } | null;
  if (typeof data?.text !== "string") {
    throw new MistralError("Il servizio di trascrizione ha dato una risposta vuota.", JSON.stringify(data).slice(0, 300));
  }
  return data.text.trim();
}
