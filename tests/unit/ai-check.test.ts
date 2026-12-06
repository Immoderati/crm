// Primo filtro IA (src/lib/ai/check.ts) con risposte di Mistral finte.
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applySuggestions, contentHash, evaluate, runCheck, type PostText } from "@/lib/ai/check";
import { STANDARD } from "@/lib/ai/standards";
import { mockMistral, withKey } from "./mistral-mock";

const words = (n: number) => Array.from({ length: n }, (_, i) => `parola${i}`).join(" ");
const post = (content = `Il sindaco ha detto perchè il bilancio è in rosso. ${words(100)}`): PostText => ({
  title: "Bilancio comunale",
  excerpt: "Il punto sui conti",
  content,
});
const empty = { sintesi: "Tutto bene.", correzioni: [], fonti_mancanti: [] };

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("runCheck", () => {
  it("senza chiave il controllo risulta 'non attivo' e non chiama Mistral", async () => {
    vi.stubEnv("MISTRAL_API_KEY", "");
    const { fetchMock } = mockMistral(empty);
    const r = await runCheck(post(), []);
    expect(r.verdict).toBe("unavailable");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("testo pulito: controllo superato", async () => {
    withKey();
    const { calls } = mockMistral(empty);
    const r = await runCheck(post(), []);
    expect(r.verdict).toBe("pass");
    expect(r.blocking_reasons).toEqual([]);
    expect(r.summary).toBe("Tutto bene.");
    // Chiede JSON con schema rigido, con la chiave giusta.
    expect(calls[0].url).toBe("https://api.mistral.ai/v1/chat/completions");
    expect(calls[0].body.response_format).toMatchObject({ type: "json_schema", json_schema: { strict: true } });
  });

  it("un errore di ortografia blocca finché l'autore non decide", async () => {
    withKey();
    mockMistral({
      ...empty,
      correzioni: [
        { campo: "testo", tipo: "ortografia", gravita: "errore", originale: "perchè", proposta: "perché", motivo: "accento" },
      ],
    });
    const r = await runCheck(post(), []);
    expect(r.verdict).toBe("fail");
    expect(r.blocking_reasons.map((x) => x.code)).toEqual(["errors"]);
    expect(r.suggestions[0]).toMatchObject({ id: "s1", campo: "testo", posizione: 20 });

    // Accettata e applicata, oppure rifiutata: si sblocca.
    expect(evaluate(r, { s1: "applied" }).verdict).toBe("pass");
    expect(evaluate(r, { s1: "rejected" }).verdict).toBe("pass");
    expect(evaluate(r, { s1: "accepted" }).verdict).toBe("fail");
  });

  it("i suggerimenti inventati (testo che non c'è) vengono scartati", async () => {
    withKey();
    mockMistral({
      ...empty,
      correzioni: [
        { campo: "testo", tipo: "ortografia", gravita: "errore", originale: "frase che non esiste", proposta: "x", motivo: "" },
        { campo: "inventato", tipo: "ortografia", gravita: "errore", originale: "sindaco", proposta: "Sindaco", motivo: "" },
        { campo: "testo", tipo: "ortografia", gravita: "errore", originale: "sindaco", proposta: "sindaco", motivo: "" },
      ],
    });
    const r = await runCheck(post(), []);
    expect(r.suggestions).toEqual([]);
    expect(r.verdict).toBe("pass");
  });

  it("non ripropone le correzioni già rifiutate dall'autore", async () => {
    withKey();
    const { calls } = mockMistral({
      ...empty,
      correzioni: [
        { campo: "testo", tipo: "ortografia", gravita: "errore", originale: "perchè", proposta: "perché", motivo: "" },
      ],
    });
    const r = await runCheck(post(), [{ originale: "perchè", proposta: "perché" }]);
    expect(r.suggestions).toEqual([]);
    expect(r.verdict).toBe("pass");
    const user = (calls[0].body.messages as { content: string }[])[1].content;
    expect(user).toContain("NON riproporle");
  });

  it("una fonte mancante 'bloccante' blocca; con il link aggiunto si sblocca", async () => {
    withKey();
    mockMistral({
      ...empty,
      fonti_mancanti: [
        { campo: "testo", frase: "il bilancio è in rosso", motivo: "Serve il documento del Comune", gravita: "bloccante" },
        { campo: "testo", frase: "Il sindaco ha detto", motivo: "meglio citare", gravita: "consiglio" },
      ],
    });
    const r = await runCheck(post(), []);
    expect(r.verdict).toBe("fail");
    expect(r.blocking_reasons.map((x) => x.code)).toEqual(["sources"]);
    const blocking = r.source_gaps.find((g) => g.gravita === "bloccante")!;
    expect(evaluate(r, { [blocking.id]: "source_added" }).verdict).toBe("pass");
  });

  it("articolo troppo corto: bloccato anche se l'IA non trova niente", async () => {
    withKey();
    mockMistral(empty);
    const r = await runCheck(post("Poche parole."), []);
    expect(r.verdict).toBe("fail");
    expect(r.blocking_reasons.map((x) => x.code)).toEqual(["short"]);
  });

  it("articolo troppo lungo: bloccato senza chiamare Mistral", async () => {
    withKey();
    const { fetchMock } = mockMistral(empty);
    const r = await runCheck(post("a".repeat(STANDARD.maxCaratteri + 1)), []);
    expect(r.verdict).toBe("fail");
    expect(r.blocking_reasons.map((x) => x.code)).toEqual(["long"]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [401, "La chiave del servizio IA non è valida."],
    [429, "Il servizio IA è occupato (troppe richieste)."],
    [500, "Il servizio IA ha risposto con un errore."],
  ])("Mistral risponde %i: verdetto 'error', con messaggio chiaro", async (status, message) => {
    withKey();
    mockMistral(() => new Response("no", { status }));
    const r = await runCheck(post(), []);
    expect(r.verdict).toBe("error");
    expect(r.blocking_reasons[0].text).toBe(message);
  });

  it("Mistral non raggiungibile o risposta rotta: verdetto 'error', mai un'eccezione", async () => {
    withKey();
    mockMistral(() => {
      throw new TypeError("fetch failed");
    });
    expect((await runCheck(post(), [])).verdict).toBe("error");

    mockMistral(() => Response.json({ choices: [{ message: { content: "{non json" }, finish_reason: "length" }] }));
    const broken = await runCheck(post(), []);
    expect(broken.verdict).toBe("error");
    expect(broken.blocking_reasons[0].text).toBe("Il servizio IA ha dato una risposta incompleta.");

    mockMistral(() => Response.json({ choices: [] }));
    expect((await runCheck(post(), [])).verdict).toBe("error");
  });

  it("timeout: verdetto 'error' con il messaggio giusto", async () => {
    withKey();
    mockMistral(() => {
      throw new DOMException("timeout", "TimeoutError");
    });
    const r = await runCheck(post(), []);
    expect(r.verdict).toBe("error");
    expect(r.blocking_reasons[0].text).toBe("Il controllo IA ci ha messo troppo.");
  });

  it("con la linea editoriale: i rilievi sono solo avvisi e la citazione viene verificata", async () => {
    withKey();
    const { calls } = mockMistral({
      ...empty,
      linea_editoriale: [
        { campo: "titolo", frase: "Bilancio", regola: "Mai titoli in maiuscolo.", spiegazione: "", proposta: "", gravita: "importante" },
        { campo: "articolo", frase: "", regola: "Regola inventata", spiegazione: "", proposta: "", gravita: "consiglio" },
      ],
    });
    const r = await runCheck(post(), [], [], { id: 7, content: "Mai titoli in maiuscolo.", created_at: "" });
    expect(r.verdict).toBe(STANDARD.lineaEditorialeBloccante ? "fail" : "pass");
    expect(r.guidelines_version_id).toBe(7);
    expect(r.guideline_findings?.map((f) => f.regola_trovata)).toEqual([true, false]);
    expect((calls[0].body.messages as { content: string }[])[0].content).toContain("versione n. 7");
  });
});

describe("contentHash", () => {
  it("è la stessa impronta del database (md5 di titolo, sommario e testo)", () => {
    const p = post();
    const expected = createHash("md5").update(`${p.title}\n${p.excerpt}\n${p.content}`).digest("hex");
    expect(contentHash(p)).toBe(expected);
  });
});

describe("applySuggestions", () => {
  it("applica le correzioni accettate e segnala quelle non più trovate", () => {
    const p = post("Un pò di testo, perchè sì.");
    const { text, result } = applySuggestions(p, [
      { id: "s1", campo: "testo", tipo: "ortografia", gravita: "errore", originale: "pò", proposta: "po'", motivo: "", posizione: 3, contesto: "" },
      { id: "s2", campo: "testo", tipo: "ortografia", gravita: "errore", originale: "perchè", proposta: "perché", motivo: "", posizione: 16, contesto: "" },
      { id: "s3", campo: "titolo", tipo: "ortografia", gravita: "errore", originale: "sparito", proposta: "x", motivo: "", posizione: 0, contesto: "" },
    ]);
    expect(text.content).toBe("Un po' di testo, perché sì.");
    expect(result).toEqual({ s1: "applied", s2: "applied", s3: "not_found" });
    expect(text.title).toBe(p.title);
  });
});
