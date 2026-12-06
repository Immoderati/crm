// "Aggiungi link": controllo dei link incollati e inserimento nel testo.
import { describe, expect, it } from "vitest";
import { cleanSourceLabel, cleanSourceUrl, insertSourceLinks } from "@/lib/ai/check";
import type { AiSourceGap } from "@/lib/ai/types";

describe("cleanSourceUrl", () => {
  it("accetta link normali e aggiunge https:// se manca", () => {
    expect(cleanSourceUrl("https://www.istat.it/dati")).toEqual({ url: "https://www.istat.it/dati" });
    expect(cleanSourceUrl("www.istat.it")).toEqual({ url: "https://www.istat.it/" });
  });

  it.each([
    ["javascript:alert(1)", /https:\/\/ o http:\/\//],
    ["data:text/html,ciao", /https:\/\/ o http:\/\//],
    ["https://utente:password@sito.it", /nome utente o password/],
    ["https://localhost", /indirizzo valido/],
    ["con spazi.it", /spazi/],
  ])("rifiuta %s", (raw, message) => {
    const r = cleanSourceUrl(raw);
    expect("error" in r && r.error).toMatch(message);
  });

  it("le parentesi nel link non rompono la nota tra parentesi", () => {
    expect(cleanSourceUrl("https://it.wikipedia.org/wiki/Roma_(città)")).toEqual({
      url: "https://it.wikipedia.org/wiki/Roma_%28citt%C3%A0%29",
    });
  });
});

describe("cleanSourceLabel", () => {
  it("toglie parentesi e a capo e taglia a 80 caratteri", () => {
    expect(cleanSourceLabel("Istat (dati)\n2024")).toBe("Istat dati 2024");
    expect(cleanSourceLabel("x".repeat(200))).toHaveLength(80);
  });
});

describe("insertSourceLinks", () => {
  const gap = (over: Partial<AiSourceGap>): AiSourceGap => ({
    id: "f1",
    campo: "testo",
    frase: "",
    motivo: "",
    gravita: "bloccante",
    posizione: -1,
    ...over,
  });

  it("mette il link subito dopo la frase, prima del punto", () => {
    const p = { title: "T", excerpt: "", content: "La disoccupazione è al 7%. Poi altro." };
    const { text, result } = insertSourceLinks(p, [
      { gap: gap({ frase: "La disoccupazione è al 7%." }), url: "https://www.istat.it/", label: "Istat" },
    ]);
    expect(text.content).toBe("La disoccupazione è al 7% (fonte: Istat, https://www.istat.it/). Poi altro.");
    expect(result).toEqual({ f1: "source_added" });
  });

  it("per il titolo il link va in fondo al testo; frase sparita = not_found", () => {
    const p = { title: "Record di turisti", excerpt: "", content: "Testo." };
    const { text, result } = insertSourceLinks(p, [
      { gap: gap({ id: "f1", campo: "titolo", frase: "Record di turisti" }), url: "https://a.it/", label: "" },
      { gap: gap({ id: "f2", frase: "non c'è più" }), url: "https://b.it/", label: "" },
    ]);
    expect(text.title).toBe("Record di turisti");
    expect(text.content).toBe('Testo.\n\nFonte per il titolo ("Record di turisti"): https://a.it/');
    expect(result).toEqual({ f1: "source_added", f2: "not_found" });
  });
});
