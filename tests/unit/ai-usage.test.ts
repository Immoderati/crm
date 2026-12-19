// Registro dei consumi: lettura del campo "usage" di Mistral, somma dei
// consumi, modello più potente per la revisione assistita. Mistral finto.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { limitedCheck, precheck, runCheck } from "@/lib/ai/check";
import { mistralModel, mistralReviewModel, mistralTranscribe, parseUsage, type AiUsage } from "@/lib/ai/mistral";
import { reviewPrecheck, runAssistedReview } from "@/lib/ai/review";
import { addUsage } from "@/lib/ai/usage";
import { mockMistral, withKey } from "./mistral-mock";

const post = { title: "Titolo", excerpt: "", content: Array.from({ length: 100 }, (_, i) => `parola${i}`).join(" ") };

const withUsage = (content: unknown, usage: Record<string, number>) =>
  Response.json({ choices: [{ message: { content: JSON.stringify(content) }, finish_reason: "stop" }], usage });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("parseUsage", () => {
  it("legge token e secondi di audio, ignora valori strani", () => {
    expect(parseUsage({ usage: { prompt_tokens: 120, completion_tokens: 30 } }, "m")).toEqual({
      model: "m",
      inputTokens: 120,
      outputTokens: 30,
      audioSeconds: 0,
    });
    expect(parseUsage({ usage: { prompt_tokens: -5, completion_tokens: "x", prompt_audio_seconds: 12 } }, "v").audioSeconds).toBe(12);
    expect(parseUsage(null, "m", 7)).toEqual({ model: "m", inputTokens: 0, outputTokens: 0, audioSeconds: 7 });
  });

  it("addUsage somma più chiamate", () => {
    const a: AiUsage = { model: "", inputTokens: 10, outputTokens: 1, audioSeconds: 0 };
    expect(addUsage(a, { model: "m", inputTokens: 5, outputTokens: 2, audioSeconds: 3 })).toEqual({
      model: "m",
      inputTokens: 15,
      outputTokens: 3,
      audioSeconds: 3,
    });
  });
});

describe("primo filtro e consumi", () => {
  it("senza chiave o con testo troppo lungo decide senza IA (niente consumo)", () => {
    vi.stubEnv("MISTRAL_API_KEY", "");
    expect(precheck(post)?.verdict).toBe("unavailable");
    withKey();
    expect(precheck(post)).toBeNull();
    expect(precheck({ ...post, content: "x".repeat(40_000) })?.verdict).toBe("fail");
  });

  it("runCheck passa i token al contatore", async () => {
    withKey();
    mockMistral(() => withUsage({ sintesi: "ok", suggerimenti: [], fonti_mancanti: [] }, { prompt_tokens: 900, completion_tokens: 40 }));
    const seen: AiUsage[] = [];
    const r = await runCheck(post, [], [], null, (u) => seen.push(u));
    expect(r.verdict).not.toBe("error");
    expect(seen).toEqual([{ model: "mistral-large-latest", inputTokens: 900, outputTokens: 40, audioSeconds: 0 }]);
  });

  it("il primo filtro usa Large 4 (Medium 3.5 è deprecato), MISTRAL_MODEL lo cambia", () => {
    vi.stubEnv("MISTRAL_MODEL", "");
    expect(mistralModel()).toBe("mistral-large-latest");
    vi.stubEnv("MISTRAL_MODEL", "mistral-5-nano");
    expect(mistralModel()).toBe("mistral-5-nano");
    vi.unstubAllEnvs();
  });

  it("i token si contano anche se la risposta non è valida", async () => {
    withKey();
    mockMistral(() =>
      Response.json({ choices: [{ message: { content: "{rotto" }, finish_reason: "length" }], usage: { prompt_tokens: 5, completion_tokens: 8000 } }),
    );
    const seen: AiUsage[] = [];
    const r = await runCheck(post, [], [], null, (u) => seen.push(u));
    expect(r.verdict).toBe("error");
    expect(seen[0].outputTokens).toBe(8000);
  });

  it("limite raggiunto: controllo 'unavailable' con il motivo", () => {
    const c = limitedCheck("Hai usato tutti i controlli IA di oggi (40).");
    expect(c.verdict).toBe("unavailable");
    expect(c.blocking_reasons).toEqual([{ code: "limit", text: "Hai usato tutti i controlli IA di oggi (40)." }]);
  });
});

describe("revisione assistita: modello più potente", () => {
  it("usa mistral-large-latest, o MISTRAL_REVIEW_MODEL se impostato", async () => {
    withKey();
    expect(mistralReviewModel()).toBe("mistral-large-latest");
    const { calls } = mockMistral(() =>
      withUsage({ sintesi: "", da_verificare: [], fonti_deboli: [] }, { prompt_tokens: 3000, completion_tokens: 200 }),
    );
    const seen: AiUsage[] = [];
    const r = await runAssistedReview(post, null, (u) => seen.push(u));
    expect(r.model).toBe("mistral-large-latest");
    expect(calls[0].body.model).toBe("mistral-large-latest");
    expect(seen).toEqual([{ model: "mistral-large-latest", inputTokens: 3000, outputTokens: 200, audioSeconds: 0 }]);

    vi.stubEnv("MISTRAL_REVIEW_MODEL", "mistral-large-4");
    expect(mistralReviewModel()).toBe("mistral-large-4");
  });

  it("senza chiave nessuna chiamata", () => {
    vi.stubEnv("MISTRAL_API_KEY", "");
    expect(reviewPrecheck(post, null)?.status).toBe("unavailable");
  });
});

describe("dettatura e consumi", () => {
  it("conta i secondi di audio detti da Mistral, o li stima dalla dimensione", async () => {
    withKey();
    const fetchMock = vi.fn(async () => Response.json({ text: "ciao", usage: { prompt_audio_seconds: 42 } }));
    vi.stubGlobal("fetch", fetchMock);
    const seen: AiUsage[] = [];
    await mistralTranscribe(new Blob([new Uint8Array(1000)], { type: "audio/webm" }), "a.webm", { onUsage: (u) => seen.push(u) });
    expect(seen[0].audioSeconds).toBe(42);

    fetchMock.mockImplementation(async () => Response.json({ text: "ciao" }));
    await mistralTranscribe(new Blob([new Uint8Array(40_000)], { type: "audio/webm" }), "a.webm", { onUsage: (u) => seen.push(u) });
    expect(seen[1].audioSeconds).toBe(10);
  });
});
