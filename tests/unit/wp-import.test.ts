// Importer WordPress: lettura dell'export, piano di scrittura, controllo delle immagini.
import { describe, expect, it } from "vitest";
import { buildPlan, decodeTermName, isOldSiteUpload, parseExport, sniffImage, storagePath } from "../../scripts/wp-import/parse.mjs";
import { copyImages } from "../../scripts/wp-import/write.mjs";

const line = (t: string, row: object) => JSON.stringify({ t, row });
const post = (o: Record<string, string> = {}) => ({
  ID: "10", post_author: "1", post_date: "2020-01-02 10:00:00", post_date_gmt: "2020-01-02 09:00:00",
  post_modified_gmt: "2020-02-02 09:00:00", post_content: "<p>x</p>", post_title: "T", post_excerpt: "",
  post_status: "publish", comment_status: "open", post_name: "t", post_type: "post", ...o,
});

function sample() {
  return parseExport(
    [
      line("user", { ID: "1", user_login: "redaz", user_nicename: "redaz", display_name: "Redazione", user_registered: "2014-12-10 16:29:03" }),
      line("post", post()),
      line("post", post({ ID: "11", post_status: "publish", post_name: "", post_date_gmt: "0000-00-00 00:00:00", post_date: "2021-03-04 12:00:00" })),
      line("post", post({ ID: "14", post_status: "pitch" })),
      line("post", post({ ID: "15", post_status: "draft" })),
      line("post", post({ ID: "12", post_status: "trash" })),
      line("post", post({ ID: "13", post_author: "999" })),
      // categoria 5 ha term_taxonomy_id 50; tag 7 ha tt 70; tag 8 non è usato
      line("term", { term_id: "4", name: "Sezioni", slug: "sezioni", taxonomy: "category", parent: "0" }),
      line("term", { term_id: "5", name: "Terza pagina", slug: "terza-pagina", taxonomy: "category", parent: "4" }),
      line("term", { term_id: "7", name: "Marx", slug: "marx", taxonomy: "post_tag", parent: "0" }),
      line("term", { term_id: "8", name: "Mai usato", slug: "mai-usato", taxonomy: "post_tag", parent: "0" }),
      line("term", { term_id: "9", name: "guest", slug: "cap-guest", taxonomy: "author", parent: "0" }),
      line("term_rel", { object_id: "10", term_taxonomy_id: "50", taxonomy: "category", term_id: "5", name: "x", slug: "terza-pagina" }),
      line("term_rel", { object_id: "10", term_taxonomy_id: "70", taxonomy: "post_tag", term_id: "7", name: "x", slug: "marx" }),
      line("term_rel", { object_id: "10", term_taxonomy_id: "90", taxonomy: "author", term_id: "9", name: "x", slug: "cap-guest" }),
      line("term_rel", { object_id: "12", term_taxonomy_id: "50", taxonomy: "category", term_id: "5", name: "x", slug: "x" }),
      line("meta", { post_id: "10", meta_key: "_thumbnail_id", meta_value: "500" }),
      line("meta", { post_id: "10", meta_key: "_yoast_wpseo_metadesc", meta_value: "descrizione" }),
      line("meta", { post_id: "10", meta_key: "_edit_lock", meta_value: "x" }),
      line("attachment", { ID: "500", guid: "https://immoderati.it/wp-content/uploads/2020/01/è foto.jpg", post_mime_type: "image/jpeg", post_title: "Foto" }),
      line("attachment", { ID: "501", guid: "https://immoderati.it/wp-content/uploads/2020/01/b.jpg", post_mime_type: "image/jpeg", post_title: "Non usata" }),
      "{ riga rotta",
    ].join("\n"),
  );
}

describe("importer WordPress: piano", () => {
  it("ignora righe rotte e conta quelle illeggibili", () => {
    expect(sample().bad).toBe(1);
  });

  it("importa solo i pubblicati; niente bozze, pitch, privati, in revisione, cestino", () => {
    const raw = parseExport(
      ["publish", "draft", "pitch", "private", "pending", "trash"]
        .map((s, i) => line("post", post({ ID: String(100 + i), post_status: s })))
        .join("\n"),
    );
    const plan = buildPlan(raw);
    expect(plan.posts.map((p) => p.id)).toEqual([100]);
    expect(plan.skipped).toEqual({ draft: 1, pitch: 1, private: 1, pending: 1, trash: 1 });
  });

  it("data GMT zero: usa la data locale", () => {
    const p = buildPlan(sample()).posts.find((x) => x.id === 11)!;
    expect(p.publishedGmt).toBeNull();
    expect(p.publishedLocal).toBe("2021-03-04 12:00:00");
  });

  it("autore sconosciuto diventa nullo", () => {
    expect(buildPlan(sample()).posts.find((p) => p.id === 13)!.authorId).toBeNull();
  });

  it("termini: id = term_taxonomy_id, tag non usati e tassonomie estranee restano fuori", () => {
    const plan = buildPlan(sample());
    const byslug = Object.fromEntries(plan.terms.map((t) => [t.slug, t]));
    expect(Object.keys(byslug).sort()).toEqual(["marx", "sezioni", "terza-pagina"]);
    expect(byslug["terza-pagina"].id).toBe(50);
    expect(byslug["terza-pagina"].wpTermId).toBe(5);
    expect(byslug["marx"].id).toBe(70);
    // il genitore (term_id 4) non ha relazioni: id di ripiego = term_id
    expect(byslug["terza-pagina"].parentId).toBe(byslug["sezioni"].id);
  });

  it("relazioni solo per articoli e termini importati", () => {
    const plan = buildPlan(sample());
    expect(plan.postTerms).toEqual([{ postId: 10, termId: 50 }, { postId: 10, termId: 70 }]);
  });

  it("meta: solo copertina e SEO", () => {
    const keys = buildPlan(sample()).metas.filter((m) => m.postId === 10).map((m) => m.key);
    expect(keys.sort()).toEqual(["_thumbnail_id", "_yoast_wpseo_metadesc"]);
  });

  it("allegati: solo quelli usati come copertina", () => {
    expect(buildPlan(sample()).attachments.map((a) => a.id)).toEqual([500]);
  });

  it("autori senza email", () => {
    const [a] = buildPlan(sample()).authors;
    expect(a).toEqual({ id: 1, login: "redaz", nicename: "redaz", display_name: "Redazione", registered: "2014-12-10 16:29:03" });
    expect(a).not.toHaveProperty("email");
  });
});

describe("importer WordPress: nomi", () => {
  it("decodifica le entità dei nomi dei termini", () => {
    expect(decodeTermName("Economia &amp; Finanza")).toBe("Economia & Finanza");
    expect(decodeTermName("L&#8217;Europa")).toBe("L’Europa");
    expect(decodeTermName("&#x2019;")).toBe("’");
    expect(decodeTermName("&#99999999;")).toBe("&#99999999;");
    expect(decodeTermName("Normale")).toBe("Normale");
  });
});

describe("importer WordPress: immagini dal vecchio sito", () => {
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)]);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);

  it("riconosce le immagini dai byte, non dal nome", () => {
    expect(sniffImage(jpeg)).toEqual({ mime: "image/jpeg", ext: "jpg" });
    expect(sniffImage(png)?.ext).toBe("png");
  });

  it("rifiuta GIF e WebP", () => {
    expect(sniffImage(Buffer.from("GIF89a" + "x".repeat(20)))).toBeNull();
    expect(sniffImage(Buffer.from("RIFF0000WEBPVP8 "))).toBeNull();
  });

  it("rifiuta SVG, HTML e PHP anche se il nome finisce in .jpg", () => {
    expect(sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(sniffImage(Buffer.from("<html><script>alert(1)</script>"))).toBeNull();
    expect(sniffImage(Buffer.from("<?php system($_GET['c']); ?>"))).toBeNull();
    expect(sniffImage(Buffer.alloc(0))).toBeNull();
  });

  it("scarica solo da https://immoderati.it/wp-content/uploads", () => {
    expect(isOldSiteUpload("https://immoderati.it/wp-content/uploads/2014/12/a.jpg")).toBe(true);
    expect(isOldSiteUpload("http://immoderati.it/wp-content/uploads/a.jpg")).toBe(false);
    expect(isOldSiteUpload("https://evil.example/wp-content/uploads/a.jpg")).toBe(false);
    expect(isOldSiteUpload("https://immoderati.it.evil.example/wp-content/uploads/a.jpg")).toBe(false);
    expect(isOldSiteUpload("https://immoderati.it:8443/wp-content/uploads/a.jpg")).toBe(false);
    expect(isOldSiteUpload("https://immoderati.it/wp-admin/x.jpg")).toBe(false);
    expect(isOldSiteUpload("https://u:p@immoderati.it/wp-content/uploads/a.jpg")).toBe(false);
  });

  it("il percorso nello Storage usa solo ID ed estensione verificata", () => {
    expect(storagePath(132, "jpg")).toBe("media/wp/132.jpg");
  });

  it("copyImages: copia le vere immagini, rifiuta le false e i redirect, con il tipo verificato", async () => {
    const rows = [
      { id: 1, guid: "https://immoderati.it/wp-content/uploads/a.jpg" },
      { id: 2, guid: "https://immoderati.it/wp-content/uploads/falso.jpg" },
      { id: 3, guid: "https://immoderati.it/wp-content/uploads/redir.jpg" },
      { id: 4, guid: "https://altro.example/x.jpg" },
    ];
    const updates: unknown[][] = [];
    const client = {
      query: async (sql: string, params?: unknown[]) => {
        if (/^select/.test(sql)) return { rows };
        updates.push(params ?? []);
        return { rows: [] };
      },
    };
    const uploads: { url: string; type: string | null }[] = [];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      const h = new Headers(init?.headers);
      if (url.endsWith("/storage/v1/bucket")) return new Response("{}", { status: 200 });
      if (url.includes("/storage/v1/object/")) {
        uploads.push({ url, type: h.get("Content-Type") });
        return new Response("{}", { status: 200 });
      }
      if (url.endsWith("a.jpg")) return new Response(png, { status: 200, headers: { "content-type": "text/html" } });
      if (url.endsWith("falso.jpg")) return new Response("<?php evil ?>", { status: 200, headers: { "content-type": "image/jpeg" } });
      if (url.endsWith("redir.jpg")) return new Response(null, { status: 302, headers: { location: "https://evil.example/x" } });
      throw new Error("indirizzo inatteso " + url);
    }) as unknown as typeof fetch;

    const stats = await copyImages(client as never, { supabaseUrl: "https://x.supabase.co", secretKey: "k", fetchImpl });
    expect(stats.copied).toBe(1);
    expect(stats.failed.map((f: { id: number }) => f.id).sort()).toEqual([2, 3, 4]);
    // il vero PNG è stato caricato come PNG anche se il sito diceva text/html
    expect(uploads).toEqual([{ url: "https://x.supabase.co/storage/v1/object/media/wp/1.png", type: "image/png" }]);
    expect(updates).toEqual([[1, "media/wp/1.png", "image/png"]]);
  });
});
