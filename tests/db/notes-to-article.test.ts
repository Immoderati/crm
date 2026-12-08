// "Trasforma in articolo": le trasformazioni le scrive solo il server, le
// leggono l'autore dell'articolo e i revisori; un limite giornaliero a
// persona; i segni "[da verificare: ...]" fermano l'invio in revisione.
import { describe, expect, it } from "vitest";
import { withDb, type Db, type User } from "./helpers";

async function transform(db: Db, who: User, postId: number) {
  await db.as("service");
  const { id } = await db.one<{ id: string }>(
    `insert into public.post_transforms (post_id, created_by, notes_content, draft_content)
     values ($1, $2, 'appunti', 'bozza') returning id`,
    [postId, who.id],
  );
  return Number(id);
}

describe("trasforma in articolo", () => {
  it("solo il server scrive le trasformazioni; nessun utente le crea o le cambia", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const admin = await db.user("admin");
      const id = await db.draft(autore);
      const t = await transform(db, autore, id);
      for (const who of [autore, admin]) {
        await db.as(who);
        await db.fails(
          "insert into public.post_transforms (post_id, notes_content) values ($1, 'x')",
          [id],
          /permission denied/,
        );
        await db.fails("update public.post_transforms set status = 'applied' where id = $1", [t], /permission denied/);
        await db.fails("delete from public.post_transforms where id = $1", [t], /permission denied/);
      }
      await db.as("anon");
      await db.fails("select * from public.post_transforms", [], /permission denied/);
    }));

  it("legge l'autore dell'articolo e i revisori, non gli altri autori", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const altro = await db.user("autore");
      const revisore = await db.user("revisore");
      const id = await db.draft(autore);
      await transform(db, autore, id);
      await db.as(autore);
      expect(await db.q("select id from public.post_transforms")).toHaveLength(1);
      await db.as(revisore);
      expect(await db.q("select id from public.post_transforms")).toHaveLength(1);
      await db.as(altro);
      expect(await db.q("select id from public.post_transforms")).toHaveLength(0);
    }));

  it("si trasforma solo una bozza", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const id = await db.pending(autore);
      await db.as("service");
      await db.fails(
        "insert into public.post_transforms (post_id, created_by) values ($1, $2)",
        [id, autore.id],
        /solo nelle bozze/,
      );
    }));

  it("limite giornaliero per persona: trasformazioni contate a parte", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      await db.as("system");
      await db.q("update public.ai_settings set daily_transforms = 2");
      const start = async () => {
        await db.as("service");
        return (await db.one<{ g: { ok: boolean; message?: string } }>(
          "select public.ai_usage_start($1, 'trasformazione') as g",
          [autore.id],
        )).g;
      };
      await db.as(autore);
      expect((await db.one<{ n: number }>("select public.my_transforms_left() as n")).n).toBe(2);
      expect((await start()).ok).toBe(true);
      expect((await start()).ok).toBe(true);
      const third = await start();
      expect(third.ok).toBe(false);
      expect(third.message).toMatch(/trasformazioni in articolo di oggi \(2\)/);
      await db.as(autore);
      expect((await db.one<{ n: number }>("select public.my_transforms_left() as n")).n).toBe(0);
      // I controlli del primo filtro hanno il loro limite.
      await db.as("service");
      expect((await db.one<{ g: { ok: boolean } }>("select public.ai_usage_start($1, 'controllo') as g", [autore.id])).g.ok).toBe(true);
    }));

  it("l'admin cambia il limite delle trasformazioni, gli altri no", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      const autore = await db.user("autore");
      await db.as(admin);
      await db.q("update public.ai_settings set daily_transforms = 5");
      await db.as(autore);
      await db.q("update public.ai_settings set daily_transforms = 99");
      await db.as("system");
      expect((await db.one<{ n: number }>("select daily_transforms as n from public.ai_settings")).n).toBe(5);
    }));

  it("con un segno da completare nel testo l'articolo non parte", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      for (const segno of ["[da verificare: delibera]", "[Manca un dato: quanti residenti]", "[fonte da aggiungere: verbale]"]) {
        const id = await db.draft(autore, "Titolo", `Il Comune ha alzato le tariffe ${segno} ad agosto.`);
        await db.aiCheck(autore, id, "pass");
        await db.as(autore);
        await db.fails("select public.submit_post($1)", [id], /punti da completare/);
        expect(await db.status(id)).toBe("draft");
      }
      // Parentesi quadre normali non fermano niente.
      const ok = await db.draft(autore, "Titolo", "Il Comune [di Valleverde] ha alzato le tariffe.");
      await db.aiCheck(autore, ok, "pass");
      await db.as(autore);
      await db.q("select public.submit_post($1)", [ok]);
      expect(await db.status(ok)).toBe("pending");
    }));
});
