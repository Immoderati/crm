// Articolo del giorno scritto dall'IA: lo salva solo il server, finisce in
// revisione con autore "Redazione IA", lo approva un revisore umano; consumi
// senza persona (tetto mensile e 3 tentativi al giorno).
import { describe, expect, it } from "vitest";
import { withDb, type Db } from "./helpers";

async function aiAuthor(db: Db) {
  await db.as("system");
  return (await db.one<{ id: string }>("select id from public.authors where login = 'redazione-ia'")).id;
}

async function dailyPost(db: Db) {
  const author = await aiAuthor(db);
  await db.as("service");
  const { id } = await db.one<{ id: string }>(
    `insert into public.posts (post_type, status, title, excerpt, content, author_id, modified_at)
     values ('post', 'pending', 'Titolo del giorno', 'Sommario', 'Testo del giorno', $1, now()) returning id`,
    [author],
  );
  await db.q(
    `insert into public.daily_articles (day, status, post_id, topic, reason) values (current_date, 'ok', $1, 'Tema', 'Perché')`,
    [id],
  );
  return Number(id);
}

describe("articolo del giorno", () => {
  it("esiste l'autore Redazione IA, senza account di accesso", () =>
    withDb(async (db) => {
      await db.as("system");
      const a = await db.one<{ profile_id: string | null; display_name: string }>(
        "select profile_id, display_name from public.authors where login = 'redazione-ia'",
      );
      expect(a).toEqual({ profile_id: null, display_name: "Redazione IA" });
    }));

  it("il server salva l'articolo in revisione e un revisore lo può approvare", () =>
    withDb(async (db) => {
      const revisore = await db.user("revisore");
      const id = await dailyPost(db);
      expect(await db.status(id)).toBe("pending");
      await db.as(revisore);
      expect(await db.q("select id from public.posts where id = $1", [id])).toHaveLength(1);
      await db.q("select public.approve_post($1)", [id]);
      expect(await db.status(id)).toBe("publish");
    }));

  it("un autore non può approvarlo e non vede il registro dell'articolo del giorno", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const revisore = await db.user("revisore");
      const id = await dailyPost(db);
      await db.as(autore);
      await db.fails("select public.approve_post($1)", [id]);
      expect(await db.q("select * from public.daily_articles")).toHaveLength(0);
      await db.as(revisore);
      expect(await db.q("select * from public.daily_articles")).toHaveLength(1);
    }));

  it("nessun utente scrive nel registro; anonimi non leggono", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      await db.as(admin);
      await db.fails(
        "insert into public.daily_articles (day, status) values (current_date, 'failed')",
        [],
        /permission denied/,
      );
      await db.as("anon");
      await db.fails("select * from public.daily_articles", [], /permission denied/);
    }));

  it("un solo articolo riuscito al giorno, ma i tentativi falliti si possono ripetere", () =>
    withDb(async (db) => {
      await dailyPost(db);
      await db.as("service");
      await db.q("insert into public.daily_articles (day, status, note) values (current_date, 'failed', 'x')");
      await db.q("insert into public.daily_articles (day, status, note) values (current_date, 'failed', 'y')");
      await db.fails(
        "insert into public.daily_articles (day, status) values (current_date, 'ok')",
        [],
        /duplicate key/,
      );
    }));

  it("il server legge la linea editoriale (serve per scrivere)", () =>
    withDb(async (db) => {
      await db.as("service");
      await db.q("select * from public.editorial_guidelines");
    }));

  it("consumi: senza persona, al massimo 5 tentativi al giorno, rispetta il tetto mensile", () =>
    withDb(async (db) => {
      await db.as("service");
      for (let i = 0; i < 5; i++) {
        const { gate } = await db.one<{ gate: { ok: boolean } }>(
          "select public.ai_usage_start(null, 'articolo_giornaliero', null) as gate",
        );
        expect(gate.ok).toBe(true);
      }
      const { gate } = await db.one<{ gate: { ok: boolean; message: string } }>(
        "select public.ai_usage_start(null, 'articolo_giornaliero', null) as gate",
      );
      expect(gate.ok).toBe(false);
      expect(gate.message).toMatch(/5 volte/);
    }));

  it("con il tetto mensile a zero l'articolo del giorno non parte", () =>
    withDb(async (db) => {
      await db.as("system");
      await db.q("update public.ai_settings set monthly_cap_eur = 0");
      await db.as("service");
      const { gate } = await db.one<{ gate: { ok: boolean } }>(
        "select public.ai_usage_start(null, 'articolo_giornaliero', null) as gate",
      );
      expect(gate.ok).toBe(false);
    }));
  it("una bozza della Redazione IA la vedono e la modificano i revisori, non gli autori", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const revisore = await db.user("revisore");
      const id = await dailyPost(db);
      await db.as(revisore);
      await db.q("select public.request_changes($1, 'Rivedi i fatti')", [id]);
      expect(await db.status(id)).toBe("draft");
      // il revisore la modifica
      const upd = await db.q("update public.posts set title = 'Nuovo titolo' where id = $1 returning id", [id]);
      expect(upd).toHaveLength(1);
      // un autore non vede né modifica la bozza
      await db.as(autore);
      expect(await db.q("select id from public.posts where id = $1", [id])).toHaveLength(0);
      expect(await db.q("update public.posts set title = 'x' where id = $1 returning id", [id])).toHaveLength(0);
    }));

  it("un revisore non modifica le bozze degli autori umani", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const revisore = await db.user("revisore");
      const id = await db.draft(autore);
      await db.as(revisore);
      expect(await db.q("update public.posts set title = 'x' where id = $1 returning id", [id])).toHaveLength(0);
    }));

  it("la bozza della Redazione IA torna in revisione solo con il controllo automatico", () =>
    withDb(async (db) => {
      const revisore = await db.user("revisore");
      const id = await dailyPost(db);
      await db.as(revisore);
      await db.q("select public.request_changes($1, 'Rivedi i fatti')", [id]);
      await db.fails("select public.submit_post($1)", [id], /deve passare il controllo automatico/);
      await db.aiCheck(revisore, id, "pass");
      await db.as(revisore);
      await db.q("select public.submit_post($1)", [id]);
      expect(await db.status(id)).toBe("pending");
    }));
});
