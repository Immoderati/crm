// Verifica in due passaggi (2FA) obbligatoria: con il solo token della
// password ("aal1") un utente non legge e non scrive nulla.
import { describe, expect, it } from "vitest";
import { withDb } from "./helpers";

describe("verifica in due passaggi", () => {
  it("ogni tabella di public ha RLS attiva e la regola \"2FA richiesta\"", () =>
    withDb(async (db) => {
      await db.as("system");
      const rows = await db.q<{ tabella: string; rls: boolean; regola: boolean }>(`
        select c.relname as tabella, c.relrowsecurity as rls,
               exists (
                 select 1 from pg_policy p
                 where p.polrelid = c.oid and p.polname = '2FA richiesta' and not p.polpermissive
               ) as regola
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind in ('r', 'p')
        order by 1`);
      expect(rows.length).toBeGreaterThan(10);
      expect(rows.filter((r) => !r.rls || !r.regola).map((r) => r.tabella)).toEqual([]);
    }));

  it("solo password: niente profilo, niente articoli, niente contatti", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const id = await db.draft(autore);
      await db.as(autore, { aal: "aal1" });
      expect(await db.q("select id from public.profiles where id = $1", [autore.id])).toHaveLength(0);
      expect(await db.q("select id from public.posts where id = $1", [id])).toHaveLength(0);
      expect(await db.q("select id from public.contacts")).toHaveLength(0);
      expect(await db.q("update public.posts set title = 'x' where id = $1 returning id", [id])).toHaveLength(0);

      await db.as(autore);
      expect(await db.q("select id from public.posts where id = $1", [id])).toHaveLength(1);
    }));

  it("solo password: le funzioni rifiutano", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const admin = await db.user("admin");
      await db.as(autore, { aal: "aal1" });
      await db.fails("select public.create_draft('t', '', $1, 't')", ["testo"], /non può scrivere/);
      await db.fails("select public.update_my_profile('Mario', 'Rossi')", [], /verifica in due passaggi/);
      await db.as(admin, { aal: "aal1" });
      await db.fails("select * from public.admin_list_users()", [], /Solo un amministratore/);
      await db.fails("select public.admin_create_invite('autore', 'Mario', '')");
      expect(await db.q("update public.profiles set role = 'revisore' where id = $1 returning id", [autore.id])).toHaveLength(0);

      await db.as(admin);
      expect((await db.q("select * from public.admin_list_users()")).length).toBeGreaterThanOrEqual(2);
    }));

  it("il sito pubblico e il server non cambiano", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const revisore = await db.user("revisore");
      const id = await db.pending(autore);
      await db.as(revisore);
      await db.q("select public.approve_post($1)", [id]);
      await db.as("anon");
      expect(await db.q("select id from public.posts where id = $1", [id])).toHaveLength(1);
      await db.as("service");
      expect(await db.q("select id from public.posts where id = $1", [id])).toHaveLength(1);
    }));
});
