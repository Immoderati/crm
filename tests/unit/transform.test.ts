// "Trasforma in articolo" (src/lib/ai/transform.ts e transform-text.ts) con
// Mistral finto.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildDraft, runTransform, transformPrecheck, type TransformOptions } from "@/lib/ai/transform";
import { findPlaceholders, hasPlaceholders, newFacts } from "@/lib/ai/transform-text";
import { mockMistral, withKey, type FakeCall } from "./mistral-mock";

const notes = {
  title: "",
  excerpt: "",
  content:
    "allora il punto è questo, il comune di Valleverde ha alzato le tariffe delle strisce blu in centro, mi pare del venti per cento " +
    "ma devo controllare la delibera. La cosa che mi colpisce è che l'hanno fatto ad agosto quando nessuno guarda. " +
    "E c'è un commerciante di via Roma, il signor Bianchi, che mi ha detto che da settembre ha perso clienti, ma è solo lui.",
};
const opts: TransformOptions = { length: "normale", headings: true, note: "" };

const reply = {
  titolo: "Valleverde, le strisce blu costano di più",
  sommario: "L'aumento è arrivato ad agosto.",
  paragrafi: [
    "Il Comune di Valleverde ha aumentato le tariffe delle strisce blu. L'aumento sarebbe del 20 per cento [da verificare: delibera].",
    "Il signor Bianchi, commerciante di via Roma, racconta di aver perso clienti da settembre [fonte da aggiungere: altre voci di commercianti].",
  ],
  fatto: ["Messo in ordine", "  "],
  non_usato: [],
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("segni da completare", () => {
  it("trova i tre segni, maiuscole comprese, e ignora le altre parentesi quadre", () => {
    const t = "A [da verificare: x]. B [Manca un dato: y]. C [fonte da aggiungere: z]. D [di Valleverde].";
    expect(findPlaceholders(t).map((p) => p.tipo)).toEqual(["da verificare", "manca un dato", "fonte da aggiungere"]);
    expect(hasPlaceholders(t)).toBe(true);
    expect(hasPlaceholders("Il Comune [di Valleverde]")).toBe(false);
  });
});

describe("fatti nuovi (controllo senza IA)", () => {
  it("un numero detto in lettere negli appunti non è nuovo, uno inventato sì", () => {
    expect(newFacts("mi pare del venti per cento", "del 20 per cento")).toEqual([]);
    expect(newFacts("ventitré persone", "23 persone")).toEqual([]);
    expect(newFacts("1.200 euro", "1200 euro")).toEqual([]);
    expect(newFacts("mi pare del venti per cento", "del 25 per cento, cioè 3.000 euro")).toEqual([
      { tipo: "numero", testo: "25" },
      { tipo: "numero", testo: "3.000" },
    ]);
  });

  it("segnala i nomi che non sono negli appunti, non quelli che cambiano solo maiuscola", () => {
    const f = newFacts(
      "il comune di valleverde e il signor bianchi",
      "Ha deciso il Comune di Valleverde. Lo dice il signor Bianchi e lo conferma l'assessore Rossi.",
    );
    expect(f).toEqual([{ tipo: "nome", testo: "Rossi" }]);
  });

  it("i segni da completare non contano come fatti nuovi", () => {
    expect(newFacts("niente", "Testo [da verificare: Delibera 2026] qui.")).toEqual([]);
  });
});

describe("transformPrecheck", () => {
  it("senza chiave: 'unavailable', senza chiamare l'IA", () => {
    vi.stubEnv("MISTRAL_API_KEY", "");
    expect(transformPrecheck(notes)?.status).toBe("unavailable");
  });

  it("appunti troppo corti: 'short'", () => {
    withKey();
    expect(transformPrecheck({ title: "", excerpt: "", content: "poche parole" })?.status).toBe("short");
    expect(transformPrecheck(notes)).toBeNull();
  });
});

describe("runTransform", () => {
  it("bozza pronta: paragrafi separati da riga vuota, segni e fatti nuovi trovati dal codice", async () => {
    withKey();
    const { calls } = mockMistral(reply);
    const r = await runTransform(notes, opts, null);
    expect(r.status).toBe("ok");
    expect(r.model).toBe("mistral-large-latest");
    expect(r.draft.title).toBe(reply.titolo);
    expect(r.draft.content.split("\n\n")).toHaveLength(2);
    expect(r.placeholders.map((p) => p.tipo)).toEqual(["da verificare", "fonte da aggiungere"]);
    expect(r.new_facts).toEqual([]);
    expect(r.done).toEqual(["Messo in ordine"]);
    const body = calls[0].body as { model: string; temperature: number; messages: { content: string }[] };
    expect(body.model).toBe("mistral-large-latest");
    expect(body.temperature).toBe(0.3);
    expect(body.messages[0].content).toContain("Usa SOLO il materiale degli appunti");
  });

  it("usa il modello di MISTRAL_TRANSFORM_MODEL", async () => {
    withKey();
    vi.stubEnv("MISTRAL_TRANSFORM_MODEL", "modello-prova");
    const { calls } = mockMistral(reply);
    expect((await runTransform(notes, opts, null)).model).toBe("modello-prova");
    expect(calls[0].body.model).toBe("modello-prova");
  });

  it("titolo e sommario dell'autore restano i suoi", () => {
    const r = buildDraft({ ...notes, title: "Il mio titolo", excerpt: "" }, reply, opts);
    expect(r.draft.title).toBe("Il mio titolo");
    expect(r.draft.excerpt).toBe(reply.sommario);
    const no = buildDraft(notes, reply, { ...opts, headings: false });
    expect(no.draft.title).toBe("");
  });

  it("un numero inventato dall'IA finisce tra i fatti nuovi", async () => {
    withKey();
    mockMistral({ ...reply, paragrafi: ["L'aumento è del 35 per cento e lo ha deciso la giunta Verdi."] });
    const r = await runTransform(notes, opts, null);
    expect(r.new_facts).toEqual([
      { tipo: "numero", testo: "35" },
      { tipo: "nome", testo: "Verdi" },
    ]);
  });

  it("errore del servizio o bozza vuota: 'error', mai un'eccezione", async () => {
    withKey();
    mockMistral(() => new Response("", { status: 503 }));
    const r = await runTransform(notes, opts, null);
    expect(r.status).toBe("error");
    expect(r.error).toContain("HTTP 503");
    mockMistral({ ...reply, paragrafi: [] });
    expect((await runTransform(notes, opts, null)).status).toBe("error");
  });
});

// Risposta di un modello che "ragiona" (mistral-large-latest): content non è
// una stringa ma una lista di pezzi, prima il ragionamento e poi il testo.
// È il caso visto in produzione l'8 dicembre 2026 ("risposta vuota").
describe("modelli che ragionano", () => {
  const chunked = (text: string | null, finish = "stop") =>
    Response.json({
      choices: [
        {
          message: {
            content: [
              { type: "thinking", thinking: [{ type: "text", text: "Prima ordino gli appunti..." }] },
              ...(text === null ? [] : [{ type: "text", text }]),
            ],
          },
          finish_reason: finish,
        },
      ],
      usage: { prompt_tokens: 900, completion_tokens: 5554 },
    });

  it("legge il testo dai pezzi 'text' e ignora il ragionamento", async () => {
    withKey();
    const json = JSON.stringify(reply);
    // Il testo può arrivare in più pezzi: si uniscono.
    mockMistral(() =>
      Response.json({
        choices: [
          {
            message: {
              content: [
                { type: "thinking", thinking: [{ type: "text", text: "{\"non\": \"questo\"}" }] },
                { type: "text", text: json.slice(0, 50) },
                { type: "text", text: json.slice(50) },
              ],
            },
            finish_reason: "stop",
          },
        ],
      }),
    );
    const r = await runTransform(notes, opts, null);
    expect(r.status).toBe("ok");
    expect(r.draft.title).toBe(reply.titolo);
  });

  it("chiede di non ragionare (reasoning_effort none) e aspetta fino a 4 minuti", async () => {
    withKey();
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const { calls } = mockMistral(reply);
    await runTransform(notes, opts, null);
    expect(calls[0].body.reasoning_effort).toBe("none");
    expect(timeout).toHaveBeenCalledWith(240_000);
  });

  it("i modelli Mistral 5 ragionano sempre: chiede il livello più basso (low)", async () => {
    withKey();
    vi.stubEnv("MISTRAL_TRANSFORM_MODEL", "mistral-5-flash");
    const { calls } = mockMistral(reply);
    await runTransform(notes, opts, null);
    expect(calls[0].body.model).toBe("mistral-5-flash");
    expect(calls[0].body.reasoning_effort).toBe("low");
    vi.unstubAllEnvs();
  });

  it("se il modello non accetta reasoning_effort, riprova una volta senza", async () => {
    withKey();
    const { calls } = mockMistral((call: FakeCall) =>
      "reasoning_effort" in call.body
        ? new Response('{"message":"reasoning_effort not supported for this model"}', { status: 400 })
        : Response.json({ choices: [{ message: { content: JSON.stringify(reply) }, finish_reason: "stop" }] }),
    );
    const r = await runTransform(notes, opts, null);
    expect(r.status).toBe("ok");
    expect(calls).toHaveLength(2);
    expect("reasoning_effort" in calls[1].body).toBe(false);
  });

  it("un altro errore 400 non fa riprovare", async () => {
    withKey();
    const { calls } = mockMistral(() => new Response('{"message":"bad schema"}', { status: 400 }));
    const r = await runTransform(notes, opts, null);
    expect(r.status).toBe("error");
    expect(calls).toHaveLength(1);
  });

  it("solo ragionamento e niente testo: errore chiaro, mai un'eccezione", async () => {
    withKey();
    mockMistral(() => chunked(null, "length"));
    const r = await runTransform(notes, opts, null);
    expect(r.status).toBe("error");
    expect(r.error).toContain("risposta incompleta");
    mockMistral(() => chunked(null));
    expect((await runTransform(notes, opts, null)).error).toContain("risposta vuota");
  });
});
