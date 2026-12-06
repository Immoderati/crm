// Flusso editoriale e permessi sugli articoli: Bozza → In revisione → Pubblicato.
import { describe, expect, it } from "vitest";
import { withDb } from "./helpers";

describe("flusso editoriale", () => {
  it("percorso completo: bozza, controllo, revisione, pubblicazione", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const revisore = await db.user("revisore");

      const id = await db.draft(autore, "Il mio primo articolo");
      expect(await db.status(id)).toBe("draft");

      await db.aiCheck(autore, id, "pass");
      await db.as(autore);
      await db.q("select public.submit_post($1)", [id]);
      expect(await db.status(id)).toBe("pending");

      await db.as(revisore);
      await db.q("select public.approve_post($1, 'Ottimo')", [id]);

      await db.as("system");
      const post = await db.one<{ status: string; published_at: Date | null; slug: string }>(
        "select status, published_at, slug from public.posts where id = $1",
        [id],
      );
      expect(post.status).toBe("publish");
      expect(post.published_at).not.toBeNull();

      const history = await db.q<{ action: string; actor_id: string }>(
        "select action::text, actor_id from public.post_reviews where post_id = $1 order by id",
        [id],
      );
      expect(history).toEqual([
        { action: "submitted", actor_id: autore.id },
        { action: "approved", actor_id: revisore.id },
      ]);

      // Una volta pubblicato, lo vede anche chi non ha fatto l'accesso.
      await db.as("anon");
      expect(await db.q("select id from public.posts where id = $1", [id])).toHaveLength(1);
    }));

  it("il revisore può rimandare all'autore solo con una nota", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const revisore = await db.user("revisore");
      const id = await db.pending(autore);

      await db.as(revisore);
      await db.fails("select public.request_changes($1, '   ')", [id], /Scrivi all'autore/);
      await db.q("select public.request_changes($1, 'Manca la fonte del dato')", [id]);
      expect(await db.status(id)).toBe("draft");

      // L'autore vede la nota e può di nuovo modificare la bozza.
      await db.as(autore);
      const notes = await db.q<{ note: string }>(
        "select note from public.post_reviews where post_id = $1 and action = 'changes_requested'",
        [id],
      );
      expect(notes).toEqual([{ note: "Manca la fonte del dato" }]);
      const updated = await db.q("update public.posts set title = 'Corretto' where id = $1 returning id", [id]);
      expect(updated).toHaveLength(1);
    }));

  it("gli slug pubblicati restano unici", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const revisore = await db.user("revisore");
      const a = await db.pending(autore);
      const b = await db.pending(autore);
      await db.as(revisore);
      await db.q("select public.approve_post($1)", [a]);
      await db.q("select public.approve_post($1)", [b]);
      await db.as("system");
      const slugs = await db.q<{ slug: string }>("select slug from public.posts where id in ($1, $2) order by id", [a, b]);
      expect(slugs.map((s) => s.slug)).toEqual(["titolo-di-prova", "titolo-di-prova-2"]);
    }));
});

describe("chi vede cosa", () => {
  it("l'autore vede le sue bozze ma non quelle degli altri; il revisore le vede tutte", () =>
    withDb(async (db) => {
      const a1 = await db.user("autore");
      const a2 = await db.user("autore");
      const revisore = await db.user("revisore");
      const mine = await db.draft(a1);
      const other = await db.draft(a2);

      await db.as(a1);
      const seen = (await db.q<{ id: string }>("select id from public.posts")).map((r) => Number(r.id));
      expect(seen).toContain(mine);
      expect(seen).not.toContain(other);

      await db.as(revisore);
      const all = (await db.q<{ id: string }>("select id from public.posts")).map((r) => Number(r.id));
      expect(all).toEqual(expect.arrayContaining([mine, other]));
    }));

  it("chi non ha fatto l'accesso vede solo articoli pubblicati senza password", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const revisore = await db.user("revisore");
      const draft = await db.draft(autore);
      const pending = await db.pending(autore);
      const published = await db.pending(autore);
      await db.as(revisore);
      await db.q("select public.approve_post($1)", [published]);

      await db.as("system");
      const { id: secret } = await db.one<{ id: string }>(
        "insert into public.posts (title, status, password) values ('Riservato', 'publish', 'segreta') returning id",
      );

      await db.as("anon");
      const seen = (await db.q<{ id: string }>("select id from public.posts")).map((r) => Number(r.id));
      expect(seen).toContain(published);
      expect(seen).not.toContain(draft);
      expect(seen).not.toContain(pending);
      expect(seen).not.toContain(Number(secret));
      // Le note di revisione e i controlli IA non sono pubblici.
      expect(await db.q("select * from public.post_reviews")).toHaveLength(0);
      expect(await db.q("select * from public.post_ai_checks")).toHaveLength(0);
    }));

  it("chi non ha fatto l'accesso non può scrivere niente", () =>
    withDb(async (db) => {
      await db.as("anon");
      await db.fails("insert into public.posts (title) values ('x')");
      await db.fails("select public.create_draft('x', '', 'y', 'x')", [], /permission denied/);
      await db.fails("insert into public.contacts (first_name) values ('x')");
    }));

  it("staff e account in attesa non possono scrivere articoli", () =>
    withDb(async (db) => {
      for (const role of ["staff", "pending"] as const) {
        const u = await db.user(role);
        await db.as(u);
        await db.fails("select public.create_draft('x', '', 'y', 'x')", [], /non può scrivere articoli/);
        await db.fails("insert into public.posts (title) values ('x')");
      }
    }));
});

describe("chi può cambiare cosa", () => {
  it("un autore non può modificare né cancellare la bozza di un altro", () =>
    withDb(async (db) => {
      const a1 = await db.user("autore");
      const a2 = await db.user("autore");
      const id = await db.draft(a2);
      await db.as(a1);
      expect(await db.q("update public.posts set title = 'preso' where id = $1 returning id", [id])).toHaveLength(0);
      expect(await db.q("delete from public.posts where id = $1 returning id", [id])).toHaveLength(0);
    }));

  it("un autore non può pubblicare da solo la sua bozza", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const id = await db.draft(autore);
      await db.as(autore);
      await db.fails("update public.posts set status = 'publish' where id = $1", [id]);
      await db.fails("select public.approve_post($1)", [id], /non più in revisione/);
      expect(await db.status(id)).toBe("draft");
    }));

  it("un autore non può cambiare autore o tipo dell'articolo", () =>
    withDb(async (db) => {
      const a1 = await db.user("autore");
      const a2 = await db.user("autore");
      await db.draft(a2); // crea la riga autore di a2
      const id = await db.draft(a1);
      await db.as("system");
      const { id: other } = await db.one<{ id: string }>("select id from public.authors where profile_id = $1", [a2.id]);
      await db.as(a1);
      await db.fails("update public.posts set author_id = $2 where id = $1", [id, other]);
      await db.fails("update public.posts set post_type = 'page' where id = $1", [id]);
    }));

  it("un autore non approva il proprio articolo in revisione e non lo modifica più", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const id = await db.pending(autore);
      await db.as(autore);
      await db.fails("select public.approve_post($1)", [id]);
      expect(await db.q("update public.posts set title = 'cambio' where id = $1 returning id", [id])).toHaveLength(0);
      expect(await db.q("delete from public.posts where id = $1 returning id", [id])).toHaveLength(0);
      expect(await db.status(id)).toBe("pending");
    }));

  it("un revisore non può approvare né rimandare un suo articolo", () =>
    withDb(async (db) => {
      const revisore = await db.user("revisore");
      const id = await db.pending(revisore);
      await db.as(revisore);
      await db.fails("select public.approve_post($1)", [id], /Non puoi revisionare un tuo articolo/);
      await db.fails("select public.request_changes($1, 'nota')", [id], /Non puoi revisionare un tuo articolo/);
      await db.fails("update public.posts set status = 'publish' where id = $1", [id], /Non puoi revisionare/);
      expect(await db.status(id)).toBe("pending");

      // Un altro revisore sì.
      const altro = await db.user("revisore");
      await db.as(altro);
      await db.q("select public.approve_post($1)", [id]);
      expect(await db.status(id)).toBe("publish");
    }));

  it("solo un revisore pubblica: staff e autori no", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const altroAutore = await db.user("autore");
      const staff = await db.user("staff");
      const id = await db.pending(autore);
      for (const u of [altroAutore, staff]) {
        await db.as(u);
        await db.fails("select public.approve_post($1)", [id]);
        expect(await db.q("update public.posts set status = 'publish' where id = $1 returning id", [id])).toHaveLength(0);
      }
      expect(await db.status(id)).toBe("pending");
    }));

  it("un articolo pubblicato non si modifica più (tranne l'admin)", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const revisore = await db.user("revisore");
      const admin = await db.user("admin");
      const id = await db.pending(autore);
      await db.as(revisore);
      await db.q("select public.approve_post($1)", [id]);

      for (const u of [autore, revisore]) {
        await db.as(u);
        expect(await db.q("update public.posts set title = 'x' where id = $1 returning id", [id])).toHaveLength(0);
      }
      await db.as(admin);
      expect(await db.q("update public.posts set title = 'Correzione admin' where id = $1 returning id", [id])).toHaveLength(1);
    }));

  it("nessuno inserisce note di revisione a nome di altri", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const revisore = await db.user("revisore");
      const id = await db.pending(autore);
      await db.as(autore);
      await db.fails("insert into public.post_reviews (post_id, action, actor_id) values ($1, 'submitted', $2)", [id, revisore.id]);
      await db.fails("insert into public.post_reviews (post_id, action) values ($1, 'approved')", [id]);
    }));
});
