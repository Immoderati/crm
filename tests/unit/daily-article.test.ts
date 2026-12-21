// Articolo del giorno: lettura dei feed, scelta delle notizie e controlli
// dell'articolo (src/lib/daily). Niente rete.
import { describe, expect, it } from "vitest";
import { FEEDS } from "@/lib/daily/config";
import { articleParagraphs, parseFeed, parseTrends } from "@/lib/daily/feeds";
import { checkPick, collectItems, hostAllowed, hostOf } from "@/lib/daily/select";
import { validateArticle } from "@/lib/daily/validate";

const NOW = Date.parse("2026-12-17T06:00:00Z");
const feed = (name: string) => FEEDS.find((f) => f.name === name)!;

const RSS = `<?xml version="1.0"?><rss><channel>
<item><title><![CDATA[Ue, accordo sul bilancio &amp; la difesa]]></title>
<link>https://www.ansa.it/sito/notizie/mondo/2026/12/17/ue-accordo.html</link>
<description><![CDATA[<p>I leader hanno trovato l'intesa.</p>]]></description>
<pubDate>Wed, 16 Dec 2026 22:00:00 GMT</pubDate></item>
<item><title>Vecchia notizia</title><link>https://www.ansa.it/vecchia.html</link><pubDate>Mon, 01 Dec 2026 10:00:00 GMT</pubDate></item>
<item><title>Notizia senza link</title><pubDate>Wed, 16 Dec 2026 22:00:00 GMT</pubDate></item>
<item><title>Altrove</title><link>https://evil.example/x</link><pubDate>Wed, 16 Dec 2026 22:00:00 GMT</pubDate></item>
</channel></rss>`;

const ATOM = `<feed><entry><title>Kyiv, nuovi aiuti</title><link rel="alternate" href="https://kyivindependent.com/aiuti/"/>
<summary>Pacchetto da 3 miliardi.</summary><updated>2026-12-17T01:00:00Z</updated></entry></feed>`;

describe("lettura dei feed", () => {
  it("legge RSS: titolo, link, sommario senza HTML, data; scarta le voci senza link", () => {
    const items = parseFeed(RSS);
    expect(items.map((i) => i.title)).toEqual(["Ue, accordo sul bilancio & la difesa", "Vecchia notizia", "Altrove"]);
    expect(items[0].summary).toBe("I leader hanno trovato l'intesa.");
    expect(items[0].publishedAt).toBe(Date.parse("2026-12-16T22:00:00Z"));
  });

  it("legge Atom con il link in href", () => {
    const [i] = parseFeed(ATOM);
    expect(i.link).toBe("https://kyivindependent.com/aiuti/");
    expect(i.summary).toContain("3 miliardi");
  });

  it("legge i trend di Google con le visite", () => {
    const xml = `<rss><channel><item><title>Legge di bilancio</title><ht:approx_traffic>200+</ht:approx_traffic></item></channel></rss>`;
    expect(parseTrends(xml)).toEqual([{ title: "Legge di bilancio", traffic: "200+" }]);
  });

  it("estrae solo i paragrafi lunghi di un articolo e rispetta il limite", () => {
    const long = "Questo è un paragrafo abbastanza lungo da essere tenuto nel testo dell'articolo letto.";
    const html = `<html><nav><p>Menu</p></nav><article><p>${long}</p><p>corto</p><p>${long} Due.</p></article></html>`;
    expect(articleParagraphs(html, 5000)).toBe(`${long}\n\n${long} Due.`);
    expect(articleParagraphs(html, 100)).toBe(long);
  });
});

describe("scelta delle notizie", () => {
  it("tiene solo le recenti del dominio della testata e toglie i doppioni", () => {
    const dup = parseFeed(RSS);
    const items = collectItems(
      [
        { feed: feed("ANSA Mondo"), items: dup },
        { feed: feed("ANSA Politica"), items: dup },
        { feed: feed("Kyiv Independent"), items: parseFeed(ATOM) },
      ],
      NOW,
    );
    expect(items.map((i) => i.title)).toEqual(["Kyiv, nuovi aiuti", "Ue, accordo sul bilancio & la difesa"]);
    expect(items.map((i) => i.id)).toEqual([1, 2]);
  });

  it("scarta le fonti bloccate dall'elenco e segna le testate a pagamento", () => {
    const nyt = [{ title: "Titolo NYT", link: "https://www.nytimes.com/a", summary: "", publishedAt: NOW - 3_600_000, traffic: "" }];
    const all = [{ feed: feed("The New York Times"), items: nyt }];
    expect(collectItems(all, NOW)[0].paywalled).toBe(true);
    expect(collectItems(all, NOW, (h) => h === "nytimes.com")).toEqual([]);
  });

  it("controlla il dominio per sottodomini senza farsi ingannare", () => {
    expect(hostAllowed(hostOf("https://edition.cnn.com/x"), ["cnn.com"])).toBe(true);
    expect(hostAllowed(hostOf("https://cnn.com.evil.io/x"), ["cnn.com"])).toBe(false);
    expect(hostAllowed(hostOf("https://notcnn.com/x"), ["cnn.com"])).toBe(false);
  });

  it("accetta una scelta solo con numeri esistenti e almeno due testate", () => {
    const items = collectItems(
      [
        { feed: feed("ANSA Mondo"), items: parseFeed(RSS) },
        { feed: feed("Kyiv Independent"), items: parseFeed(ATOM) },
      ],
      NOW,
    );
    const ok = checkPick(items, [1, 2, 2, 99, "x"]);
    expect(ok.ok && ok.picked.length).toBe(2);
    const one = checkPick(items, [1]);
    expect(one.ok).toBe(false);
  });
});

const URL_A = "https://www.ansa.it/a.html";
const URL_B = "https://kyivindependent.com/b/";
const material = `Indirizzo: ${URL_A}\nIl Consiglio ha stanziato 3 miliardi per Kyiv.\nIndirizzo: ${URL_B}`;
const words = (n: number) => Array.from({ length: n }, (_, i) => ["alfa", "beta", "gamma", "delta", "sigma", "omega", "zeta"][i % 7]).join(" ");
const good = {
  title: "Ue, via libera ai nuovi aiuti",
  excerpt: "Il Consiglio ha deciso.",
  content: `Il Consiglio ha stanziato 3 miliardi (fonte: ANSA, ${URL_A}). ${words(300)} (fonte: Kyiv Independent, ${URL_B}).\n\n## La nostra opinione\n\n${words(300)}`,
};

describe("controlli dell'articolo scritto dall'IA", () => {
  it("un articolo corretto passa, senza avvisi", () => {
    const v = validateArticle(good, [URL_A, URL_B], material);
    expect(v.errors).toEqual([]);
    expect(v.warnings).toEqual([]);
    expect(v.sourcesCited).toHaveLength(2);
  });

  it("rifiuta gli indirizzi inventati", () => {
    const v = validateArticle({ ...good, content: `${good.content} (fonte: Blog, https://finto.example/x)` }, [URL_A, URL_B], material);
    expect(v.errors.join(" ")).toMatch(/inventarli/);
  });

  it("rifiuta un articolo corto, senza opinione, con una sola testata o con parentesi quadre", () => {
    const short = validateArticle({ ...good, content: `Poco (fonte: ANSA, ${URL_A}).` }, [URL_A, URL_B], material);
    expect(short.errors.join(" ")).toMatch(/troppo corto/);
    expect(short.errors.join(" ")).toMatch(/La nostra opinione/);
    expect(short.errors.join(" ")).toMatch(/almeno 2/);
    const brackets = validateArticle({ ...good, content: `${good.content}\n\n[da verificare: x]` }, [URL_A, URL_B], material);
    expect(brackets.errors.join(" ")).toMatch(/parentesi quadre/);
  });

  it("segnala al revisore i numeri che non stanno nelle fonti, senza bloccare", () => {
    const v = validateArticle({ ...good, content: good.content.replace("3 miliardi", "7 miliardi") }, [URL_A, URL_B], material);
    expect(v.errors).toEqual([]);
    expect(v.warnings.join(" ")).toMatch(/7/);
  });

  it("sopra il limite di avviso passa con un avviso, solo oltre le 2000 parole rifiuta", () => {
    const body = (n: number) => `Fatto (fonte: ANSA, ${URL_A}) e (fonte: Kyiv, ${URL_B}). ${words(n)}\n\n## La nostra opinione\n\n${words(40)}`;
    const long = validateArticle({ ...good, content: body(1500) }, [URL_A, URL_B], material);
    expect(long.errors).toEqual([]);
    expect(long.warnings.join(" ")).toMatch(/Articolo lungo/);
    const huge = validateArticle({ ...good, content: body(2100) }, [URL_A, URL_B], material);
    expect(huge.errors.join(" ")).toMatch(/troppo lungo/);
  });
});
