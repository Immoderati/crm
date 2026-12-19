import "server-only";

// Chiamata a Mistral (solo lato server). La chiave arriva dalla variabile
// d'ambiente MISTRAL_API_KEY impostata su Vercel: non va mai scritta nel codice.

const ENDPOINT = "https://api.mistral.ai/v1/chat/completions";
// Medium 3.5 è deprecato da Mistral dal 31/10/2026 (ritiro 30/04/2027):
// il primo filtro usa Large 4, il suggerito da Mistral.
const DEFAULT_MODEL = "mistral-large-latest";

export function mistralModel() {
  return process.env.MISTRAL_MODEL?.trim() || DEFAULT_MODEL;
}

// Modello della revisione assistita (revisore): più potente di quello del
// primo filtro, perché deve ragionare su linea editoriale e fonti. Costa di
// più: il registro dei consumi lo conta al suo prezzo (ai_model_prices).
const DEFAULT_REVIEW_MODEL = "mistral-large-latest";

export function mistralReviewModel() {
  return process.env.MISTRAL_REVIEW_MODEL?.trim() || DEFAULT_REVIEW_MODEL;
}

// Modello di "Trasforma in articolo": deve riscrivere appunti in un articolo
// senza inventare niente, quindi uno dei più capaci (richiesta del
// proprietario: Large). Si cambia con MISTRAL_TRANSFORM_MODEL.
const DEFAULT_TRANSFORM_MODEL = "mistral-large-latest";

export function mistralTransformModel() {
  return process.env.MISTRAL_TRANSFORM_MODEL?.trim() || DEFAULT_TRANSFORM_MODEL;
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

// Consumo di una chiamata, letto dal campo "usage" della risposta di Mistral.
// Serve al registro dei consumi (src/lib/ai/usage.ts).
export type AiUsage = { model: string; inputTokens: number; outputTokens: number; audioSeconds: number };
export type UsageMeter = (usage: AiUsage) => void;

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

export function parseUsage(data: unknown, model: string, fallbackAudioSeconds = 0): AiUsage {
  const u = (data as { usage?: Record<string, unknown> } | null)?.usage ?? {};
  const audio = num(u.prompt_audio_seconds);
  return {
    model,
    inputTokens: Math.round(num(u.prompt_tokens)),
    outputTokens: Math.round(num(u.completion_tokens)),
    audioSeconds: audio || fallbackAudioSeconds,
  };
}

// Testo della risposta. I modelli che "ragionano" (per esempio
// mistral-large-latest) non danno una stringa ma una lista di pezzi:
// prima il ragionamento (type "thinking"), poi la risposta (type "text").
// Si tiene solo il testo della risposta; null se non c'è.
export function messageText(content: unknown): string | null {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return null;
  const text = content
    .filter(
      (c): c is { type: string; text: string } =>
        !!c && typeof c === "object" && (c as { type?: unknown }).type === "text" &&
        typeof (c as { text?: unknown }).text === "string",
    )
    .map((c) => c.text)
    .join("");
  return text.trim() ? text : null;
}

// Quanto ragionamento chiedere al modello. "none" = risposta diretta: più
// veloce e meno token. Se un modello non accetta il parametro, si riprova
// una volta senza (vedi mistralJson).
export type ReasoningEffort = "none" | "low" | "high";

// I modelli Mistral 5 (Flash, Nano; anteprima di dicembre 2026) ragionano
// sempre: "none" non esiste, il livello più basso è "low".
export function defaultReasoning(model: string): ReasoningEffort {
  return /^mistral-5-/i.test(model.trim()) ? "low" : "none";
}

const rejectsReasoning = (status: number, body: string) =>
  (status === 400 || status === 422) && /reasoning/i.test(body);

// Chiede a Mistral una risposta JSON che rispetta lo schema dato.
export async function mistralJson(
  messages: Message[],
  schemaName: string,
  schema: Record<string, unknown>,
  {
    timeoutMs = 50_000,
    maxTokens = 8_000,
    onUsage,
    model = mistralModel(),
    temperature = 0.1,
    reasoning,
  }: {
    timeoutMs?: number;
    maxTokens?: number;
    onUsage?: UsageMeter;
    model?: string;
    temperature?: number;
    reasoning?: ReasoningEffort | null;
  } = {},
): Promise<unknown> {
  const key = process.env.MISTRAL_API_KEY?.trim();
  if (!key) throw new MistralError("Il controllo IA non è attivo.", "MISTRAL_API_KEY mancante");

  // Un solo limite di tempo per tutta la chiamata, anche se si riprova.
  const signal = AbortSignal.timeout(timeoutMs);
  const send = async (effort: ReasoningEffort | null) => {
    try {
      return await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model,
          messages,
          temperature,
          max_tokens: maxTokens,
          ...(effort ? { reasoning_effort: effort } : {}),
          response_format: {
            type: "json_schema",
            json_schema: { name: schemaName, strict: true, schema },
          },
        }),
        signal,
        cache: "no-store",
      });
    } catch (e) {
      const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      throw new MistralError(
        timeout ? "Il controllo IA ci ha messo troppo." : "Il servizio IA non è raggiungibile.",
        String(e),
      );
    }
  };

  const effort = reasoning === undefined ? defaultReasoning(model) : reasoning;
  let res = await send(effort);
  let body = "";
  if (!res.ok) {
    body = (await res.text().catch(() => "")).slice(0, 500);
    // Modello che non accetta reasoning_effort: si riprova senza.
    if (effort && rejectsReasoning(res.status, body)) {
      res = await send(null);
      body = res.ok ? "" : (await res.text().catch(() => "")).slice(0, 500);
    }
  }

  if (!res.ok) {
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
  // I token sono spesi anche se poi la risposta non è valida: si contano subito.
  onUsage?.(parseUsage(data, model));
  const choice = data?.choices?.[0];
  const content = messageText(choice?.message?.content);
  if (content === null) {
    if (choice?.finish_reason === "length") {
      throw new MistralError("Il servizio IA ha dato una risposta incompleta.", "finish_reason=length, nessun testo");
    }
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
  {
    language = "it",
    timeoutMs = 50_000,
    onUsage,
  }: { language?: string; timeoutMs?: number; onUsage?: UsageMeter } = {},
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
  // Se Mistral non dice quanti secondi di audio ha letto, si stima dalla
  // dimensione (circa 4 KB al secondo, come una registrazione compressa del browser).
  onUsage?.(parseUsage(data, mistralSttModel(), Math.ceil(audio.size / 4_000)));
  if (typeof data?.text !== "string") {
    throw new MistralError("Il servizio di trascrizione ha dato una risposta vuota.", JSON.stringify(data).slice(0, 300));
  }
  return data.text.trim();
}
