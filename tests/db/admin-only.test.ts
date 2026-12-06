// Tabelle e azioni riservate: ruoli, utenti, linea editoriale, contatti,
// revisione assistita, archivio WordPress.
import { describe, expect, it } from "vitest";
import { withDb } from "./helpers";

describe("ruoli e profili", () => {
  it("nessuno si cambia il ruolo da solo", () =>
    withDb(async (db) => {
      for (const role of ["pending", "staff", "autore", "revisore"] as const) {
        const u = await db.user(role);
        await db.as(u);
        await db.fails("update public.profiles set role = 'admin' where id = $1", [u.id]);
        const { r } = await db.one<{ r: string }>("select role::text as r from public.profiles where id = $1", [u.id]);
        expect(r).toBe(role);
      }
    }));

  it("solo l'admin cambia il ruolo degli altri", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      const revisore = await db.user("revisore");
      const target = await db.user("pending");
      await db.as(revisore);
      expect(await db.q("update public.profiles set role = 'autore' where id = $1 returning id", [target.id])).toHaveLength(0);
      await db.as(admin);
      expect(await db.q("update public.profiles set role = 'autore' where id = $1 returning id", [target.id])).toHaveLength(1);
    }));

  it("l'elenco utenti con le email è solo per l'admin", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      const revisore = await db.user("revisore");
      await db.as(revisore);
      await db.fails("select * from public.admin_list_users()", [], /Solo un amministratore/);
      await db.as("anon");
      await db.fails("select * from public.admin_list_users()", [], /permission denied/);
      await db.as(admin);
      expect((await db.q("select * from public.admin_list_users()")).length).toBeGreaterThanOrEqual(2);
    }));

  it("un account in attesa non vede i profili degli altri", () =>
    withDb(async (db) => {
      const pending = await db.user("pending");
      await db.user("autore");
      await db.as(pending);
      const rows = await db.q<{ id: string }>("select id from public.profiles");
      expect(rows.map((r) => r.id)).toEqual([pending.id]);
    }));

  it("nessuno si collega da solo a un autore del vecchio sito", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const admin = await db.user("admin");
      await db.as("system");
      const { id: legacy } = await db.one<{ id: string }>(
        "insert into public.authors (login, display_name) values ('vecchio', 'Firma storica') returning id",
      );
      await db.as(autore);
      await db.fails("update public.profiles set legacy_author_id = $2 where id = $1", [autore.id, legacy], /amministratore/);
      await db.fails("update public.profiles set invited_by = $2 where id = $1", [autore.id, admin.id], /amministratore/);
      // Nome e cognome invece sì.
      await db.q("select public.update_my_profile('Anna', 'Bianchi')");
      await db.as(admin);
      expect(
        await db.q("update public.profiles set legacy_author_id = $2 where id = $1 returning id", [autore.id, legacy]),
      ).toHaveLength(1);
    }));
});

describe("linea editoriale", () => {
  it("la scrive solo l'admin, la leggono autori e revisori, lo storico non si cambia", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      const autore = await db.user("autore");
      const staff = await db.user("staff");

      await db.as(autore);
      await db.fails("insert into public.editorial_guidelines (content) values ('regole mie')");
      await db.as(admin);
      await db.q("insert into public.editorial_guidelines (content) values ('Niente insulti.')");
      await db.fails("update public.editorial_guidelines set content = 'cambiata'", [], /permission denied/);
      await db.fails("delete from public.editorial_guidelines", [], /permission denied/);

      await db.as(autore);
      expect(await db.q("select content from public.editorial_guidelines")).toEqual([{ content: "Niente insulti." }]);
      await db.as(staff);
      expect(await db.q("select content from public.editorial_guidelines")).toHaveLength(0);
      await db.as("anon");
      expect(await db.q("select content from public.editorial_guidelines")).toHaveLength(0);
    }));
});

describe("revisione assistita", () => {
  it("solo i revisori la chiedono e la leggono, solo su articoli in revisione", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const revisore = await db.user("revisore");
      const draft = await db.draft(autore);
      const pending = await db.pending(autore);

      await db.as(autore);
      await db.fails("insert into public.post_ai_reviews (post_id, status) values ($1, 'ok')", [pending]);
      await db.as(revisore);
      await db.fails("insert into public.post_ai_reviews (post_id, status) values ($1, 'ok')", [draft]);
      await db.q("insert into public.post_ai_reviews (post_id, status) values ($1, 'ok')", [pending]);
      await db.fails("update public.post_ai_reviews set summary = 'x'", [], /permission denied/);

      await db.as(autore);
      expect(await db.q("select * from public.post_ai_reviews")).toHaveLength(0);
    }));
});

describe("contatti", () => {
  it("li vede e scrive solo chi è abilitato; cancella solo l'admin", () =>
    withDb(async (db) => {
      const pending = await db.user("pending");
      const staff = await db.user("staff");
      const admin = await db.user("admin");

      await db.as(pending);
      await db.fails("insert into public.contacts (first_name) values ('Anna')");
      await db.as(staff);
      const { id } = await db.one<{ id: string }>("insert into public.contacts (first_name) values ('Anna') returning id");
      expect(await db.q("delete from public.contacts where id = $1 returning id", [id])).toHaveLength(0);
      await db.as(pending);
      expect(await db.q("select * from public.contacts")).toHaveLength(0);
      await db.as(admin);
      expect(await db.q("delete from public.contacts where id = $1 returning id", [id])).toHaveLength(1);
    }));
});

describe("archivio WordPress", () => {
  it("solo l'admin scrive autori, impostazioni e metadati", () =>
    withDb(async (db) => {
      const revisore = await db.user("revisore");
      const admin = await db.user("admin");
      await db.as(revisore);
      await db.fails("insert into public.authors (login) values ('x')");
      await db.fails("insert into public.site_options (name, value) values ('x', 'y')");
      await db.fails("insert into public.terms (taxonomy, name, slug) values ('category', 'X', 'x')");
      await db.as(admin);
      await db.q("insert into public.site_options (name, value) values ('x', 'y')");
      await db.as("anon");
      expect(await db.q("select * from public.site_options")).toHaveLength(0);
      // Gli anonimi leggono solo id/slug/nome degli autori che hanno pubblicato
      // (sito pubblico): niente "select *", e qui nessuno ha pubblicato.
      await db.fails("select * from public.authors", [], /permission denied/);
      expect(await db.q("select id, nicename, display_name from public.authors")).toHaveLength(0);
    }));
});
