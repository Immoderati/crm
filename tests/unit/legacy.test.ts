// Vecchi indirizzi di WordPress -> nuovi indirizzi.
import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP_SEGMENTS, isUnknownPath, legacyRedirect, legacySlugCandidate } from "@/lib/public/legacy";

const go = (url: string) => {
  const u = new URL(url, "https://x.it");
  return legacyRedirect(u.pathname, u.searchParams);
};

describe("legacyRedirect", () => {
  it.each([
    ["/2024/05/17/titolo-articolo/", "/a/titolo-articolo"],
    ["/2024/05/titolo-articolo", "/a/titolo-articolo"],
    ["/2024/titolo-articolo/", "/a/titolo-articolo"],
    ["/2024/05/17/titolo-articolo/amp/", "/a/titolo-articolo"],
    ["/2024/05/17/Città-Aperta/", "/a/citt%C3%A0-aperta"],
    ["/?p=123", "/p/123"],
    ["/?page_id=45", "/p/45"],
    ["/?s=bilancio comunale", "/cerca?q=bilancio%20comunale"],
    ["/?paged=3", "/?pagina=3"],
    ["/page/2/", "/?pagina=2"],
    ["/category/politica/", "/categoria/politica"],
    ["/category/italia/politica/page/4/", "/categoria/politica?pagina=4"],
    ["/tag/conti/page/2/", "/tag/conti?pagina=2"],
    ["/tag/conti/feed/", "/feed"],
    ["/author/mario/", "/autore/mario"],
    ["/author/mario/page/2", "/autore/mario?pagina=2"],
    ["/archives/987", "/p/987"],
    ["/feed/rss2/", "/feed"],
    ["/comments/feed/", "/feed"],
    ["/titolo-articolo/feed/", "/feed"],
  ])("%s -> %s", (from, to) => {
    expect(go(from)).toBe(to);
  });

  it.each([
    ["/"],
    ["/?pagina=2"],
    ["/a/titolo"],
    ["/tag/conti"],
    ["/categoria/politica"],
    ["/feed"],
    ["/articoli"],
    ["/2024/05/"], // archivi per data: non esistono più
    ["/2024/05/17/"],
    ["/?p=abc"],
  ])("%s non è un vecchio URL", (url) => {
    expect(go(url)).toBeNull();
  });
});

describe("percorsi sconosciuti", () => {
  it("slug da cercare per i permalink /%postname%/ e /%category%/%postname%/", () => {
    expect(legacySlugCandidate("/titolo-articolo/")).toBe("titolo-articolo");
    expect(legacySlugCandidate("/politica/titolo-articolo/")).toBe("titolo-articolo");
    expect(legacySlugCandidate("/titolo-articolo/amp")).toBe("titolo-articolo");
    expect(legacySlugCandidate("/a/titolo")).toBeNull();
    expect(legacySlugCandidate("/wp-login.php")).toBeNull();
    expect(legacySlugCandidate("/wp-admin/")).toBeNull();
    expect(legacySlugCandidate("/_next/data")).toBeNull();
    expect(legacySlugCandidate("/x/y/z/w")).toBeNull();
  });

  it("isUnknownPath: le pagine del sito non sono sconosciute", () => {
    for (const p of ["/", "/articoli/3", "/a/x", "/login", "/sitemap.xml", "/llms.txt", "/.well-known/x", "/_next/x"]) {
      expect(isUnknownPath(p), p).toBe(false);
    }
    expect(isUnknownPath("/titolo-articolo")).toBe(true);
  });

  it("APP_SEGMENTS contiene ogni cartella di src/app (anche quelle del gruppo (sito))", () => {
    const app = path.resolve(import.meta.dirname, "../../src/app");
    const top = (dir: string) =>
      readdirSync(dir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name);
    const groups = top(app).filter((n) => n.startsWith("("));
    const segments = [...top(app).filter((n) => !n.startsWith("(")), ...groups.flatMap((g) => top(path.join(app, g)))];
    for (const s of segments) expect(APP_SEGMENTS.has(s), `aggiungi "${s}" a APP_SEGMENTS in src/lib/public/legacy.ts`).toBe(true);
  });
});
