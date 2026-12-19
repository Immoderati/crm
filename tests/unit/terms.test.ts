import { describe, expect, it } from "vitest";
import { cleanTagName, parseTermsForm, resolveAiTerms, termsPrompt, uniqueTags } from "@/lib/terms";

const cats = [
  { id: 1, name: "Europa", slug: "europa" },
  { id: 2, name: "Diritti civili", slug: "diritti-civili" },
  { id: 3, name: "Ambiente", slug: "ambiente" },
];

describe("tag", () => {
  it("pulisce i nomi", () => {
    expect(cleanTagName("  #Parlamento   europeo, ")).toBe("Parlamento europeo");
    expect(cleanTagName("a")).toBeNull();
    expect(cleanTagName("???")).toBeNull();
    expect(cleanTagName("x".repeat(61))).toBeNull();
    expect(cleanTagName(5)).toBeNull();
  });

  it("toglie i doppioni per slug e rispetta il massimo", () => {
    expect(uniqueTags(["Ucraina", "ucraina", "#UCRAINA", "Clima"])).toEqual([
      { name: "Ucraina", slug: "ucraina" },
      { name: "Clima", slug: "clima" },
    ]);
    expect(uniqueTags(Array.from({ length: 20 }, (_, i) => `tag ${i}`))).toHaveLength(8);
    expect(uniqueTags(["è già", "Città"])[0].slug).toBe("e-gia");
  });
});

describe("modulo dell'editor", () => {
  it("legge categorie e tag", () => {
    const f = new FormData();
    f.append("categoria", "1");
    f.append("categoria", "1");
    f.append("categoria", "abc");
    f.append("categoria", "-4");
    f.append("tag", "Clima");
    f.append("tag", "x");
    expect(parseTermsForm(f)).toEqual({ categoryIds: [1], tags: [{ name: "Clima", slug: "clima" }] });
  });
});

describe("scelte dell'IA", () => {
  const known = [{ name: "Ucraina", slug: "ucraina" }];

  it("riconosce le categorie per nome o slug e scarta quelle inventate", () => {
    const r = resolveAiTerms({ categorie: ["Diritti Civili", "europa", "Inventata", "Ambiente"], tag: [] }, cats, known);
    expect(r.categoryIds).toEqual([2, 1]); // massimo 2
    expect(resolveAiTerms({ categorie: "Europa", tag: null }, cats, known)).toEqual({ categoryIds: [], tags: [] });
  });

  it("i tag esistenti mantengono il loro nome, gli altri sono nuovi", () => {
    const r = resolveAiTerms({ categorie: [], tag: ["UCRAINA", "Nato", 7, "nato"] }, cats, known);
    expect(r.tags).toEqual([
      { name: "Ucraina", slug: "ucraina" },
      { name: "Nato", slug: "nato" },
    ]);
  });

  it("il prompt elenca categorie e tag", () => {
    const p = termsPrompt(cats, known);
    expect(p).toContain("- Diritti civili");
    expect(p).toContain("Ucraina");
  });
});
