import { describe, expect, it } from "vitest";
import { cleanArticleText, dedupeCitations, stripTracking, stripTrackingInText } from "@/lib/daily/links";
import { applyFixes, isSafeFix, parseFixes } from "@/lib/daily/proofread";
import { filterNameWarnings, nameWarnings } from "@/lib/daily/names";
import { validateArticle } from "@/lib/daily/validate";

describe("link senza tracciamento", () => {
  it("toglie utm_*, at_* e simili, tiene il resto", () => {
    expect(stripTracking("https://www.bbc.com/news/articles/c1?at_medium=RSS&at_campaign=rss&utm_source=x")).toBe("https://www.bbc.com/news/articles/c1");
    expect(stripTracking("https://example.com/p?id=7&utm_medium=a&fbclid=zz")).toBe("https://example.com/p?id=7");
    expect(stripTracking("non un indirizzo")).toBe("non un indirizzo");
  });
  it("pulisce gli indirizzi nel testo senza mangiare il punto finale", () => {
    expect(stripTrackingInText("(fonte: BBC, https://bbc.com/a?utm_x=1). Fine https://bbc.com/b?at_medium=1.")).toBe(
      "(fonte: BBC, https://bbc.com/a). Fine https://bbc.com/b.",
    );
  });
});

describe("citazioni ripetute", () => {
  const c = "(fonte: ANSA, https://ansa.it/a)";
  it("una citazione ripetuta in un paragrafo resta una sola, in fondo", () => {
    expect(dedupeCitations(`Uno. ${c} Due. ${c} Tre. ${c}`)).toBe(`Uno. Due. Tre. ${c}`);
  });
  it("citazioni di fonti diverse restano, paragrafi senza ripetizioni e sottotitoli non si toccano", () => {
    const d = "(fonte: BBC, https://bbc.com/b)";
    const ok = `## Titolo (fonte: x)\n\nUno. ${c} Due. ${d}`;
    expect(dedupeCitations(ok)).toBe(ok);
    expect(dedupeCitations(`A ${c} B ${d} C ${c}`)).toBe(`A B C ${c} ${d}`);
  });
  it("cleanArticleText fa entrambe le cose", () => {
    expect(cleanArticleText("Uno (fonte: A, https://a.it/x?utm_a=1). Due (fonte: A, https://a.it/x).")).toBe(
      "Uno. Due. (fonte: A, https://a.it/x)",
    );
  });
});

describe("rilettura: correzioni sicure", () => {
  it("applica solo correzioni che compaiono una volta e non toccano numeri, link o citazioni", () => {
    const art = { title: "Titolo", excerpt: "Sommario", content: "Ha concluded il vertice. Costa 20 milioni (fonte: A, https://a.it). Si è gettato la spugna." };
    const { article, applied } = applyFixes(art, [
      { trova: "Ha concluded", sostituisci: "Ha concluso" },
      { trova: "20 milioni", sostituisci: "30 milioni" },
      { trova: "https://a.it", sostituisci: "https://b.it" },
      { trova: "inesistente", sostituisci: "x" },
    ]);
    expect(applied).toHaveLength(1);
    expect(article.content).toContain("Ha concluso il vertice");
    expect(article.content).toContain("20 milioni (fonte: A, https://a.it)");
  });
  it("rifiuta una correzione ambigua (testo presente due volte) o vuota", () => {
    const art = { title: "t", excerpt: "e", content: "uno due uno" };
    expect(applyFixes(art, [{ trova: "uno", sostituisci: "tre" }]).applied).toHaveLength(0);
    expect(isSafeFix({ trova: "a", sostituisci: " " })).toBe(false);
  });
  it("legge male la risposta senza lanciare errori", () => {
    expect(parseFixes(null)).toEqual([]);
    expect(parseFixes({ correzioni: [1, { trova: "a", sostituisci: "b" }] })).toHaveLength(1);
  });
});

describe("avvisi sui nomi", () => {
  const w = ["Nome non trovato nelle fonti lette: Usa", "Nome non trovato nelle fonti lette: Mario", "Numero non trovato nelle fonti lette: 7"];
  it("il codice li segnala tutti", () => {
    const body = Array.from({ length: 600 }, () => "parola").join(" ");
    const v = validateArticle(
      { title: "T", excerpt: "E", content: `Ieri gli Usa hanno parlato con Mario Rossi.\n\n${body}\n\n## La nostra opinione\n\nOk.` },
      [],
      "Testo fonte senza nomi.",
    );
    expect(v.warnings.join(" ")).toMatch(/Usa/);
  });
  it("l'IA toglie solo gli avvisi sui nomi che scarta; i numeri restano", () => {
    expect(nameWarnings(w)).toEqual(["Usa", "Mario"]);
    expect(filterNameWarnings(w, { da_controllare: ["mario", "Inventato"] })).toEqual([w[1], w[2]]);
  });
  it("risposta illeggibile: restano tutti", () => {
    expect(filterNameWarnings(w, null)).toEqual(w);
    expect(filterNameWarnings(w, { da_controllare: "x" })).toEqual(w);
  });
});
