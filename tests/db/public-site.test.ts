// Sito pubblico: cosa può leggere un lettore senza account (ruolo anon).
import { describe, expect, it } from "vitest";
import { withDb, type Db, type User } from "./helpers";

async function published(db: Db, autore: User, revisore: User, title = "Pubblicato") {
  const id = await db.pending(autore, title);
  await db.as(revisore);
  await db.q("select public.approve_post($1, '')", [id]);
  return id;
}

describe("sito pubblico (anon)", () => {
  it("vede solo gli articoli pubblicati, mai bozze o articoli in revisione", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const revisore = await db.user("revisore");
      const pub = await published(db, autore, revisore);
      const draft = await db.draft(autore, "Bozza");
      const pending = await db.pending(autore, "In revisione");

      await db.as("anon");
      const ids = (await db.q<{ id: string }>("select id from public.posts")).map((r) => Number(r.id));
      expect(ids).toContain(pub);
      expect(ids).not.toContain(draft);
      expect(ids).not.toContain(pending);
    }));

  it("dell'autore legge solo id, slug e nome, e solo se ha pubblicato", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const revisore = await db.user("revisore");
      const altro = await db.user("autore");
      await published(db, autore, revisore);
      await db.draft(altro, "Solo bozze");

      await db.as("anon");
      const rows = await db.q<{ display_name: string | null }>("select id, nicename, display_name from public.authors");
      expect(rows).toHaveLength(1);
      await db.fails("select email from public.authors", [], /permission denied/);
      await db.fails("select login from public.authors", [], /permission denied/);
      await db.fails("select profile_id from public.authors", [], /permission denied/);
    }));

  it("non legge email e IP di chi commenta, né dati della redazione", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const revisore = await db.user("revisore");
      const pub = await published(db, autore, revisore);
      await db.as("system");
      await db.q(
        "insert into public.comments (post_id, author_name, author_email, author_ip, content, status) values ($1, 'Lettore', 'l@x.it', '1.2.3.4', 'Bello', '1')",
        [pub],
      );

      await db.as("anon");
      expect(await db.q("select id, author_name, content from public.comments")).toHaveLength(1);
      await db.fails("select author_email from public.comments", [], /permission denied/);
      await db.fails("select author_ip from public.comments", [], /permission denied/);
      expect(await db.q("select 1 from public.post_reviews")).toHaveLength(0);
      expect(await db.q("select 1 from public.profiles")).toHaveLength(0);
      expect(await db.q("select 1 from public.post_ai_checks")).toHaveLength(0);
      expect(await db.q("select 1 from public.post_meta")).toHaveLength(0);
    }));

  it("non può scrivere", () =>
    withDb(async (db) => {
      await db.as("anon");
      await db.fails("insert into public.posts (title, status) values ('x', 'publish')", [], /permission denied/);
      await db.fails("insert into public.terms (taxonomy, name, slug) values ('category', 'x', 'x')", [], /permission denied/);
    }));

  it("vede la copertina solo degli articoli pubblicati", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const revisore = await db.user("revisore");
      const pub = await published(db, autore, revisore);
      const draft = await db.draft(autore, "Bozza con foto");
      await db.as("system");
      const [img] = await db.q<{ id: string }>(
        "insert into public.posts (post_type, status, guid, mime_type) values ('attachment', 'inherit', 'https://example.org/foto.jpg', 'image/jpeg') returning id",
      );
      for (const p of [pub, draft]) {
        await db.q("insert into public.post_meta (post_id, meta_key, meta_value) values ($1, '_thumbnail_id', $2)", [p, img.id]);
      }

      await db.as("anon");
      const covers = await db.q<{ post_id: string; url: string }>(
        "select post_id, url from public.public_post_covers($1::bigint[])",
        [[pub, draft]],
      );
      expect(covers.map((c) => Number(c.post_id))).toEqual([pub]);
      expect(covers[0].url).toBe("https://example.org/foto.jpg");
    }));
});
