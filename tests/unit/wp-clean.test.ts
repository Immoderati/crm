// Pulizia del testo importato da WordPress: conversione, immagini, ripristino.
import { describe, expect, it } from "vitest";
import { decodeEntities, imageUrls, needsCleaning, rewriteImageUrls, wpToText } from "../../scripts/wp-clean/convert.mjs";
import { plainText } from "../../src/lib/public/site";
import { copyInlineImages, inlineStoragePath } from "../../scripts/wp-clean/images.mjs";

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)]);

describe("wpToText", () => {
  it("toglie i commenti dei blocchi e gli attributi di stile", () => {
    const out = wpToText('<!-- wp:paragraph -->\n<p style="text-align: justify;">Ciao <strong>mondo</strong>.</p>\n<!-- /wp:paragraph -->');
    expect(out).toBe("Ciao **mondo**.");
  });

  it("separa i paragrafi con una riga vuota e decodifica le entità", () => {
    expect(wpToText("<p>Uno &amp; due</p>\r\n<p>Tre &egrave; &#8217;qui&#x2019;</p>")).toBe("Uno & due\n\nTre è ’qui’");
  });

  it("titoli, elenchi (anche annidati) e citazioni", () => {
    const out = wpToText("<h2><strong>Titolo</strong></h2><ul><li>uno</li><li>due<ol><li>sub</li></ol></li></ul><blockquote><p>A</p><p>B</p></blockquote>");
    expect(out).toBe("## Titolo\n\n- uno\n- due\n  1. sub\n\n> A\n>\n> B");
  });

  it("link: aggiunge l'indirizzo, ma non quando il testo è già l'indirizzo", () => {
    expect(wpToText('<p><a href="https://x.it/a">questo</a> e <a href="https://y.it/">https://y.it/</a></p>')).toBe("questo (https://x.it/a) e https://y.it/");
  });

  it("scarta script, stili, moduli e contenuti nascosti", () => {
    const out = wpToText('<p>Testo</p><script src="x">alert(1)</script><style>p{}</style><h1 id="hiddenContent">nascosto</h1><div style="display:none">no</div><p>Fine</p>');
    expect(out).toBe("Testo\n\nFine");
    expect(out).not.toMatch(/alert|nascosto/);
  });

  it("didascalie [caption]: l'immagine tiene la didascalia, senza il codice", () => {
    const out = wpToText('[caption id="attachment_1" align="aligncenter" width="300"]<a href="https://immoderati.it/wp-content/uploads/a.jpg"><img src="https://immoderati.it/wp-content/uploads/a-300x200.jpg" alt="foto"></a> Foto di Mario [/caption]');
    expect(out).toBe("![Foto di Mario](https://immoderati.it/wp-content/uploads/a-300x200.jpg)");
  });

  it("figure con figcaption e immagini senza didascalia", () => {
    expect(wpToText('<figure class="wp-block-image"><img src="https://immoderati.it/wp-content/uploads/b.png" alt="Un [grafico]"><figcaption>Fonte: Istat</figcaption></figure>')).toBe(
      "![Fonte: Istat](https://immoderati.it/wp-content/uploads/b.png)",
    );
    expect(wpToText('<p>Testo</p><img src="//immoderati.it/wp-content/uploads/c.jpg" alt="Un [grafico]">')).toBe("Testo\n\n![Un grafico](https://immoderati.it/wp-content/uploads/c.jpg)");
  });

  it("le immagini della CDN di Jetpack tornano all'indirizzo originale; gli emoji restano testo", () => {
    expect(wpToText('<img src="https://i0.wp.com/www.immoderati.it/wp-content/uploads/2020/12/x.jpg?ssl=1" alt="">')).toBe("![](https://www.immoderati.it/wp-content/uploads/2020/12/x.jpg)");
    expect(wpToText('<p>Ciao <img class="emoji" alt="😀" src="https://s.w.org/images/core/emoji/14/72x72/1f600.png"></p>')).toBe("Ciao 😀");
  });

  it("tweet, embed e video diventano il loro indirizzo", () => {
    const out = wpToText(
      '<figure class="wp-block-embed"><div class="wp-block-embed__wrapper">\nhttps://twitter.com/x/status/1\n</div></figure><p><iframe src="//www.youtube.com/embed/abcdefghijk" width="1"></iframe></p>[embedyt] https://www.youtube.com/watch?v=zzzzzzzzzzz [/embedyt]',
    );
    expect(out).toBe("https://twitter.com/x/status/1\n\nhttps://www.youtube.com/watch?v=abcdefghijk\n\nhttps://www.youtube.com/watch?v=zzzzzzzzzzz");
  });

  it("toglie i codici dei plugin ma lascia le parentesi quadre del testo", () => {
    const out = wpToText("<p>[emailpetition id=3]Vedi Paris, Science Po. 1st ed. [ebook] Available at: sito</p>");
    expect(out).toBe("Vedi Paris, Science Po. 1st ed. [ebook] Available at: sito");
  });

  it("senza blocchi dell'editor, gli a capo semplici restano e due a capo fanno un paragrafo", () => {
    expect(wpToText("Prima riga\nseconda riga\n\nNuovo paragrafo")).toBe("Prima riga\nseconda riga\n\nNuovo paragrafo");
    expect(wpToText("<!-- wp:paragraph --><p>una\nriga</p><!-- /wp:paragraph -->")).toBe("una riga");
  });

  it("il grassetto non ha spazi dentro i segni e non resta spaiato", () => {
    expect(wpToText("<p>a<strong> b </strong>c</p>")).toBe("a **b** c");
    expect(wpToText("<strong><p>uno</p><p>due</p></strong>")).toBe("uno\n\ndue");
  });

  it("tabelle: una riga per riga, celle separate da |", () => {
    expect(wpToText("<table><tbody><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></tbody></table>")).toBe("a | b\n\nc | d");
  });

  it("il testo con un '<' vero non rompe nulla", () => {
    expect(wpToText("<p>5 < 6 e << non chiuso</p>")).toBe("5 < 6 e << non chiuso");
  });

  it("non lascia HTML in uscita e non cambia il testo già semplice", () => {
    expect(needsCleaning("Testo semplice\n\n- uno\n- due")).toBe(false);
    expect(needsCleaning("<p>x</p>")).toBe(true);
    expect(needsCleaning("a &amp; b")).toBe(true);
    expect(needsCleaning("[caption id=1]x[/caption]")).toBe(true);
    expect(wpToText("<p>x</p>")).not.toMatch(/[<>]/);
  });

  it("un secondo passaggio sul risultato non lo cambia", () => {
    const once = wpToText('<h2>T</h2><p>Un <a href="https://x.it">link</a> &amp; <strong>grassetto</strong></p><ul><li>a</li></ul>');
    expect(wpToText(once)).toBe(once);
  });
});

describe("decodeEntities", () => {
  it("decodifica nome, decimali ed esadecimali; lascia il resto", () => {
    expect(decodeEntities("&amp; &#233; &#xE8; &nbsp;&unknown;")).toBe("& é è  &unknown;");
  });
});

describe("immagini nel testo", () => {
  const url = "https://immoderati.it/wp-content/uploads/2020/a.jpg";
  const text = `Testo\n\n![Didascalia](${url})\n\n![](https://altro.example/x.jpg)`;

  it("trova gli indirizzi e li riscrive", () => {
    expect(imageUrls(text)).toEqual([url, "https://altro.example/x.jpg"]);
    expect(rewriteImageUrls(text, new Map([[url, "https://s/x.jpg"]]))).toContain("![Didascalia](https://s/x.jpg)");
  });

  function fakeFetch(calls: string[], opts: { body?: Buffer; status?: number } = {}) {
    return (async (input: string | URL, init?: RequestInit) => {
      const u = String(input);
      calls.push(`${init?.method ?? "GET"} ${u}`);
      if (u.endsWith("/storage/v1/bucket")) return new Response("{}", { status: 200 });
      if (u.includes("/storage/v1/object/")) return new Response("{}", { status: 200 });
      return new Response(new Uint8Array(opts.body ?? JPEG), { status: opts.status ?? 200 });
    }) as typeof fetch;
  }

  it("copia solo le immagini del vecchio sito e riscrive il testo", async () => {
    const calls: string[] = [];
    const r = await copyInlineImages([{ id: 1, content: text }], { supabaseUrl: "https://p.supabase.co", secretKey: "k", fetchImpl: fakeFetch(calls) });
    expect(r.copied).toBe(1);
    expect(r.external).toBe(1);
    expect(r.failed).toEqual([]);
    const path = inlineStoragePath(url, "jpg");
    expect(r.updates[0].content).toContain(`![Didascalia](https://p.supabase.co/storage/v1/object/public/${path})`);
    expect(r.updates[0].content).toContain("https://altro.example/x.jpg");
    expect(calls.filter((c) => c.startsWith("GET")).every((c) => c.includes("immoderati.it"))).toBe(true);
  });

  it("rifiuta ciò che non è davvero JPEG/PNG o non risponde, e non tocca il testo", async () => {
    const html = await copyInlineImages([{ id: 1, content: text }], {
      supabaseUrl: "https://p.supabase.co", secretKey: "k", fetchImpl: fakeFetch([], { body: Buffer.from("<html>no</html>") }),
    });
    expect(html.copied).toBe(0);
    expect(html.failed[0].reason).toMatch(/JPEG o un PNG/);
    expect(html.updates).toEqual([]);
    const gone = await copyInlineImages([{ id: 1, content: text }], { supabaseUrl: "https://p.supabase.co", secretKey: "k", fetchImpl: fakeFetch([], { status: 404 }) });
    expect(gone.failed[0].reason).toBe("HTTP 404");
  });
});

describe("testo pulito nel sito", () => {
  it("sommari e tempi di lettura non contano immagini, citazioni e righe", () => {
    expect(plainText("## Titolo\n\n![Didascalia](https://x/y.jpg)\n\n> Citazione **forte**\n\n---\n\nFine")).toBe("Titolo\n\n\n\nCitazione forte\n\n\n\nFine");
  });
});
