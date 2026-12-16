// Pulizia del testo WordPress su un database vero: copia dell'originale,
// ripetibilità, annullamento, permessi.
import { describe, expect, it } from "vitest";
import type pg from "pg";
import { cleanImages, cleanPosts, undoClean } from "../../scripts/wp-clean/run.mjs";
import { withDb, type Db } from "./helpers";

const client = (db: Db) => (db as unknown as { client: pg.Client }).client;
const HTML = '<!-- wp:paragraph --><p style="x">Ciao <strong>mondo</strong> &amp; tutti</p><!-- /wp:paragraph -->';

async function seed(db: Db) {
  await db.as("system");
  await db.q(
    "insert into public.posts (id, title, content, status, slug) values (9001, 'A', $1, 'publish', 'a'), (9002, 'B', 'Già semplice', 'publish', 'b'), (9003, 'C', '<script>x</script>', 'publish', 'c')",
    [HTML],
  );
}
const content = async (db: Db, id: number) => (await db.one<{ content: string }>("select content from public.posts where id = $1", [id])).content;

describe("pulizia testi WordPress", () => {
  it("salva l'originale e riscrive il testo; il testo semplice non si tocca", () =>
    withDb(async (db) => {
      await seed(db);
      const s = await cleanPosts(client(db), { transaction: false });
      expect(s).toMatchObject({ cleaned: 1, untouched: 1 });
      expect(s.emptied.map(Number)).toEqual([9003]); // sparirebbe tutto: non si tocca
      expect(await content(db, 9001)).toBe("Ciao **mondo** & tutti");
      expect(await content(db, 9002)).toBe("Già semplice");
      expect(await content(db, 9003)).toBe("<script>x</script>");
      expect((await db.one<{ content: string }>("select content from private.post_content_originals where post_id = 9001")).content).toBe(HTML);
      expect(Number((await db.one<{ n: string }>("select count(*) n from private.post_content_originals")).n)).toBe(1);
    }));

  it("la prova (dry-run) non scrive nulla", () =>
    withDb(async (db) => {
      await seed(db);
      const s = await cleanPosts(client(db), { dryRun: true });
      expect(s.cleaned).toBe(1);
      expect(await content(db, 9001)).toBe(HTML);
      expect(Number((await db.one<{ n: string }>("select count(*) n from private.post_content_originals")).n)).toBe(0);
    }));

  it("si può rilanciare: non rifà gli articoli già puliti e non perde l'originale", () =>
    withDb(async (db) => {
      await seed(db);
      await cleanPosts(client(db), { transaction: false });
      await db.q("update public.posts set content = 'Corretto nel CRM <b>x</b>' where id = 9001");
      const again = await cleanPosts(client(db), { transaction: false });
      expect(again.cleaned).toBe(0);
      expect(await content(db, 9001)).toBe("Corretto nel CRM <b>x</b>");
      expect((await db.one<{ content: string }>("select content from private.post_content_originals where post_id = 9001")).content).toBe(HTML);
    }));

  it("--only pulisce solo gli articoli indicati", () =>
    withDb(async (db) => {
      await seed(db);
      await db.q("insert into public.posts (id, title, content, status, slug) values (9004, 'D', '<p>altro</p>', 'publish', 'd')");
      const s = await cleanPosts(client(db), { only: [9004], transaction: false });
      expect(s.cleaned).toBe(1);
      expect(await content(db, 9004)).toBe("altro");
      expect(await content(db, 9001)).toBe(HTML);
    }));

  it("annulla: rimette l'originale e cancella la copia", () =>
    withDb(async (db) => {
      await seed(db);
      await cleanPosts(client(db), { transaction: false });
      const u = await undoClean(client(db), { transaction: false });
      expect(u.restored).toBe(1);
      expect(await content(db, 9001)).toBe(HTML);
      expect(Number((await db.one<{ n: string }>("select count(*) n from private.post_content_originals")).n)).toBe(0);
    }));

  it("le immagini del vecchio sito vengono copiate e gli indirizzi nel testo cambiano", () =>
    withDb(async (db) => {
      await db.as("system");
      const old = "https://immoderati.it/wp-content/uploads/2020/a.jpg";
      await db.q("insert into public.posts (id, title, content, status, slug) values (9010, 'I', $1, 'publish', 'i')", [`Testo\n\n![Didascalia](${old})\n\nFine`]);
      const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
      const fetchImpl = (async (input: string | URL) => (String(input).includes("/storage/") ? new Response("{}") : new Response(jpeg))) as typeof fetch;
      const r = await cleanImages(client(db), { supabaseUrl: "https://p.supabase.co", secretKey: "k", fetchImpl });
      expect(r).toMatchObject({ posts: 1, updated: 1, copied: 1 });
      const text = await content(db, 9010);
      expect(text).toMatch(/!\[Didascalia\]\(https:\/\/p\.supabase\.co\/storage\/v1\/object\/public\/media\/wp\/inline\/[0-9a-f]{16}\.jpg\)/);
      // un secondo giro non trova più nulla da copiare
      expect(await cleanImages(client(db), { supabaseUrl: "https://p.supabase.co", secretKey: "k", fetchImpl })).toMatchObject({ copied: 0, updated: 0 });
    }));

  it("la copia degli originali non è leggibile da lettori, autori e revisori", () =>
    withDb(async (db) => {
      await seed(db);
      await cleanPosts(client(db), { transaction: false });
      await db.as("anon");
      await db.fails("select * from private.post_content_originals", [], /permission denied|schema private/);
      const author = await db.user("autore");
      await db.as(author);
      await db.fails("select * from private.post_content_originals", [], /permission denied|schema private/);
      await db.fails("insert into private.post_content_originals (post_id, content) values (9002, 'x')", [], /permission denied|schema private/);
    }));
});
