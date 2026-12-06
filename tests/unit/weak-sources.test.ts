// Fonti deboli: l'IA deve sempre dire PERCHÉ una fonte è debole
// (src/lib/ai/sources.ts), nel primo filtro e nella revisione assistita.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runCheck } from "@/lib/ai/check";
import { runAssistedReview } from "@/lib/ai/review";
import { MISSING_REASON, normalizeWeakSources } from "@/lib/ai/sources";
import { mockMistral, withKey } from "./mistral-mock";

const words = (n: number) => Array.from({ length: n }, (_, i) => `parola${i}`).join(" ");
const post = { title: "Titolo", excerpt: "", content: `Secondo un post su Facebook il 40% è d'accordo. ${words(100)}` };
const weak = {
  campo: "testo",
  frase: "Secondo un post su Facebook il 40% è d'accordo.",
  fonte: "un post su Facebook",
  tipo: "social",
  motivo: "Un post sui social non dimostra un dato statistico: serve il sondaggio originale.",
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("normalizeWeakSources", () => {
  it("tiene il motivo, scarta le voci rotte, numera", () => {
    const r = normalizeWeakSources(
      [weak, { ...weak, campo: "boh" }, { ...weak, frase: " " }, null, "x", { ...weak, tipo: "inventato", motivo: "boh" }],
      10,
    );
    expect(r).toEqual([
      { id: "w1", ...weak },
      { id: "w2", ...weak, tipo: "altro", motivo: MISSING_REASON },
    ]);
  });

  it("rispetta il massimo", () => {
    expect(normalizeWeakSources(Array(5).fill(weak), 2).map((w) => w.id)).toEqual(["w1", "w2"]);
  });
});

describe("primo filtro", () => {
  it("chiede le fonti deboli con il motivo e le salva come avvisi (non bloccano)", async () => {
    withKey();
    const { calls } = mockMistral({ sintesi: "Ok.", correzioni: [], fonti_mancanti: [], fonti_deboli: [weak] });
    const r = await runCheck(post, []);
    expect(r.verdict).toBe("pass");
    expect(r.weak_sources).toEqual([{ id: "w1", ...weak }]);

    const format = calls[0].body.response_format as { json_schema: { schema: Record<string, unknown> } };
    const schema = format.json_schema.schema as { required: string[]; properties: Record<string, { items: { required: string[] } }> };
    expect(schema.required).toContain("fonti_deboli");
    expect(schema.properties.fonti_deboli.items.required).toContain("motivo");
    const system = (calls[0].body.messages as { content: string }[])[0].content;
    expect(system).toMatch(/FONTI DEBOLI/);
    expect(system).toMatch(/SEMPRE in "motivo" il perché/);
  });

  it("senza IA le fonti deboli restano vuote", async () => {
    vi.stubEnv("MISTRAL_API_KEY", "");
    expect((await runCheck(post, [])).weak_sources).toEqual([]);
  });
});

describe("revisione assistita", () => {
  it("le fonti deboli hanno tipo e motivo", async () => {
    withKey();
    mockMistral({ sintesi: "Ok.", da_verificare: [], fonti_deboli: [weak] });
    const r = await runAssistedReview(post, null);
    expect(r.weak_sources).toEqual([{ id: "w1", ...weak }]);
  });
});
