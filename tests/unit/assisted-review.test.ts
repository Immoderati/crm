// Revisione assistita (src/lib/ai/review.ts) con Mistral finto.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runAssistedReview } from "@/lib/ai/review";
import { mockMistral, withKey } from "./mistral-mock";

const p = { title: "Titolo", excerpt: "", content: "Secondo alcuni il 40% è d'accordo." };

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("runAssistedReview", () => {
  it("senza chiave: 'unavailable'", async () => {
    vi.stubEnv("MISTRAL_API_KEY", "");
    expect((await runAssistedReview(p, null)).status).toBe("unavailable");
  });

  it("report pronto: tiene solo i punti ben formati e li numera", async () => {
    withKey();
    mockMistral({
      sintesi: "Da verificare il dato.",
      da_verificare: [
        { campo: "testo", frase: "il 40% è d'accordo", motivo: "Numero senza fonte" },
        { campo: "boh", frase: "x", motivo: "" },
        { campo: "testo", frase: "  ", motivo: "" },
      ],
      fonti_deboli: [{ campo: "testo", frase: "Secondo alcuni", fonte: "alcuni", motivo: "Fonte vaga" }],
    });
    const r = await runAssistedReview(p, null);
    expect(r.status).toBe("ok");
    expect(r.to_verify).toEqual([{ id: "v1", campo: "testo", frase: "il 40% è d'accordo", motivo: "Numero senza fonte" }]);
    expect(r.weak_sources.map((w) => w.id)).toEqual(["w1"]);
    expect(r.violations).toEqual([]);
  });

  it("errore del servizio: 'error', mai un'eccezione", async () => {
    withKey();
    mockMistral(() => new Response("", { status: 503 }));
    const r = await runAssistedReview(p, null);
    expect(r.status).toBe("error");
    expect(r.error).toContain("HTTP 503");
  });
});
