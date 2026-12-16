// Import WordPress su un database vero: scrittura, ripetibilità e cosa vede il pubblico.
import { describe, expect, it } from "vitest";
import pg from "pg";
import { buildPlan, parseExport } from "../../scripts/wp-import/parse.mjs";
import { writePlan } from "../../scripts/wp-import/write.mjs";
import { withDb, type Db } from "./helpers";

const line = (t: string, row: object) => JSON.stringify({ t, row });
const post = (o: Record<string, string>) => ({
  ID: "10", post_author: "1", post_date: "2020-01-02 10:00:00", post_date_gmt: "2020-01-02 09:00:00",
  post_modified_gmt: "2020-02-02 09:00:00", post_content: "<p>Ciao</p>", post_title: "Titolo", post_excerpt: "",
  post_status: "publish", comment_status: "open", post_name: "titolo", post_type: "post", ...o,
});
const plan = () =>
  buildPlan(
    parseExport(
      [
        line("user", { ID: "1", user_login: "redaz", user_nicename: "redaz", display_name: "Redazione", user_registered: "2014-12-10 16:29:03" }),
        line("user", { ID: "2", user_login: "solobozze", user_nicename: "solobozze", display_name: "Solo Bozze", user_registered: "2015-01-01 00:00:00" }),
        line("post", post({})),
        line("post", post({ ID: "11", post_status: "publish", post_name: "secondo" })),
        line("post", post({ ID: "12", post_status: "pitch", post_name: "idea", post_author: "2", post_date_gmt: "0000-00-00 00:00:00" })),
        line("post", post({ ID: "13", post_status: "draft", post_name: "", post_author: "2" })),
        line("post", post({ ID: "14", post_status: "pending", post_name: "in-revisione" })),
        line("post", post({ ID: "15", post_status: "private", post_name: "privato" })),
        line("term", { term_id: "4", name: "Sezioni", slug: "sezioni", taxonomy: "category", parent: "0" }),
        line("term", { term_id: "5", name: "Terza pagina", slug: "terza-pagina", taxonomy: "category", parent: "4" }),
        line("term", { term_id: "7", name: "Marx", slug: "marx", taxonomy: "post_tag", parent: "0" }),
        line("term_rel", { object_id: "10", term_taxonomy_id: "50", taxonomy: "category", term_id: "5" }),
        line("term_rel", { object_id: "10", term_taxonomy_id: "70", taxonomy: "post_tag", term_id: "7" }),
        line("term_rel", { object_id: "11", term_taxonomy_id: "50", taxonomy: "category", term_id: "5" }),
        line("meta", { post_id: "10", meta_key: "_thumbnail_id", meta_value: "500" }),
        line("meta", { post_id: "10", meta_key: "_yoast_wpseo_metadesc", meta_value: "descrizione" }),
        line("attachment", { ID: "500", guid: "https://immoderati.it/wp-content/uploads/2020/01/foto.jpg", post_mime_type: "image/jpeg", post_title: "Foto" }),
      ].join("\n"),
    ),
  );

const run = (db: Db) => writePlan((db as unknown as { client: pg.Client }).client, plan(), { transaction: false });

describe("import WordPress", () => {
  it("scrive tutto con gli ID originali e riallinea le sequenze", () =>
    withDb(async (db) => {
      await db.as("system");
      const out = await run(db);
      expect(out).toMatchObject({ authors: 2, terms: 3, posts: 2, attachments: 1, postTerms: 3 });
      const ids = (await db.q<{ id: string }>("select id from public.posts order by id")).map((r) => Number(r.id));
      expect(ids).toEqual([10, 11, 500]);
      // un articolo nuovo riceve un ID oltre quelli importati
      const next = await db.one<{ id: string }>("insert into public.posts (title) values ('nuovo') returning id");
      expect(Number(next.id)).toBeGreaterThan(500);
    }));

  it("date, stati, genitore dei termini e conteggi", () =>
    withDb(async (db) => {
      await db.as("system");
      await run(db);
      const p = await db.one<{ published_at: Date; status: string }>("select published_at, status from public.posts where id = 10");
      expect(p.published_at.toISOString()).toBe("2020-01-02T09:00:00.000Z");
      // bozze, pitch, in revisione e privati non entrano
      expect(Number((await db.one<{ n: string }>("select count(*) n from public.posts where id in (12, 13, 14, 15)")).n)).toBe(0);
      const t = await db.one<{ parent: string; count: string }>(
        "select (select slug from public.terms where id = t.parent_id) as parent, count from public.terms t where slug = 'terza-pagina'",
      );
      expect(t.parent).toBe("sezioni");
      expect(Number(t.count)).toBe(2);
    }));

  it("si può rilanciare senza duplicare né sovrascrivere le modifiche fatte nel CRM", () =>
    withDb(async (db) => {
      await db.as("system");
      await run(db);
      await db.q("update public.posts set title = 'Corretto nel CRM' where id = 10");
      const again = await run(db);
      expect(again).toMatchObject({ authors: 0, terms: 0, posts: 0, attachments: 0, postTerms: 0, metas: 0 });
      expect((await db.one<{ title: string }>("select title from public.posts where id = 10")).title).toBe("Corretto nel CRM");
      expect(Number((await db.one<{ n: string }>("select count(*) n from public.post_meta where post_id = 10")).n)).toBe(2);
    }));

  it("i lettori anonimi vedono solo il pubblicato, con copertina e senza email", () =>
    withDb(async (db) => {
      await db.as("system");
      await run(db);
      await db.as("anon");
      const ids = (await db.q<{ id: string }>("select id from public.posts")).map((r) => Number(r.id));
      expect(ids).toEqual([10, 11]);
      const authors = await db.q<{ id: string }>("select id from public.authors");
      expect(authors.map((a) => Number(a.id))).toEqual([1]); // chi ha solo bozze non si vede
      const covers = await db.q<{ post_id: string; url: string }>("select * from public.public_post_covers(array[10, 11])");
      expect(covers).toHaveLength(1);
      expect(covers[0].url).toContain("/wp-content/uploads/2020/01/foto.jpg");
      const terms = await db.q<{ slug: string }>("select slug from public.terms order by slug");
      expect(terms.map((x) => x.slug)).toContain("terza-pagina");
    }));
});
