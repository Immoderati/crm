// Elenco delle fonti bloccate o da segnalare (src/lib/sources/domains.ts).
// Le stesse regole stanno nel database: vedi tests/db/source-domains.test.ts.
import { describe, expect, it } from "vitest";
import { cleanDomain, findListed, hostMatches, normalizeHost, textLinks, type SourceDomain } from "@/lib/sources/domains";

const list: SourceDomain[] = [
  { domain: "bufale.example", level: "blocca", reason: "Sito di bufale" },
  { domain: "blog.example.org", level: "segnala", reason: "Blog personale" },
];

describe("domini", () => {
  it("normalizza: minuscolo, senza www, porta, utente e punto finale", () => {
    expect(normalizeHost("WWW.Istat.IT")).toBe("istat.it");
    expect(normalizeHost("user@www.istat.it:443")).toBe("istat.it");
    expect(normalizeHost("istat.it.")).toBe("istat.it");
  });

  it("un dominio copre i sottodomini, non i nomi simili", () => {
    expect(hostMatches("news.bufale.example", "bufale.example")).toBe(true);
    expect(hostMatches("bufale.example", "bufale.example")).toBe(true);
    expect(hostMatches("nobufale.example", "bufale.example")).toBe(false);
    expect(hostMatches("bufale.example.it", "bufale.example")).toBe(false);
  });

  it("trova i link nel testo semplice e nell'HTML, senza la punteggiatura finale", () => {
    const links = textLinks('Lo dice l\'Istat (fonte: Istat, https://www.istat.it/dati?x=1). Vedi <a href="http://Bufale.example/a">qui</a>.');
    expect(links).toEqual([
      { url: "https://www.istat.it/dati?x=1", host: "istat.it" },
      { url: "http://Bufale.example/a", host: "bufale.example" },
    ]);
  });

  it("findListed: prima le bloccate, con i link che le citano", () => {
    const hits = findListed(
      {
        excerpt: "Secondo https://blog.example.org/post",
        content: "Dati da https://news.bufale.example/x e https://news.bufale.example/x, poi https://istat.it",
      },
      list,
    );
    expect(hits).toEqual([
      { ...list[0], urls: ["https://news.bufale.example/x"] },
      { ...list[1], urls: ["https://blog.example.org/post"] },
    ]);
    expect(findListed({ excerpt: "", content: "Solo https://example.org/blog" }, list)).toEqual([]);
  });

  it("cleanDomain accetta un dominio o un link e rifiuta il resto", () => {
    expect(cleanDomain("Esempio.it")).toEqual({ domain: "esempio.it" });
    expect(cleanDomain("https://www.esempio.it/pagina?x=1")).toEqual({ domain: "esempio.it" });
    expect(cleanDomain("perché.it")).toEqual({ domain: "xn--perch-fsa.it" });
    expect(cleanDomain("")).toHaveProperty("error");
    expect(cleanDomain("non un dominio")).toHaveProperty("error");
    expect(cleanDomain("localhost")).toHaveProperty("error");
  });
});
