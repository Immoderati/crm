// Consumi e limiti dell'IA: registro ai_usage, limiti per persona, tetto
// mensile, prezzi per modello. Solo il server (service_role) scrive i consumi.
import { describe, expect, it } from "vitest";
import { withDb, type Db, type User } from "./helpers";

type Gate = { ok: boolean; id?: number; message?: string };

async function start(db: Db, who: User, feature: string, postId: number | null = null) {
  await db.as("service");
  const { gate } = await db.one<{ gate: Gate }>("select public.ai_usage_start($1, $2, $3) as gate", [who.id, feature, postId]);
  return gate;
}

async function finish(db: Db, id: number, model: string, input: number, output: number, audio = 0, ok = true) {
  await db.as("service");
  await db.q("select public.ai_usage_finish($1, $2, $3, $4, $5, $6)", [id, ok, model, input, output, audio]);
}

async function setLimits(db: Db, values: Record<string, number>) {
  await db.as("system");
  for (const [k, v] of Object.entries(values)) {
    await db.q(`update public.ai_settings set ${k} = $1`, [v]);
  }
}

describe("consumi IA", () => {
  it("solo il server apre e chiude i consumi; nessun utente li scrive o cancella", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const admin = await db.user("admin");
      const gate = await start(db, autore, "controllo");
      expect(gate.ok).toBe(true);
      for (const who of [autore, admin] as const) {
        await db.as(who);
        await db.fails("select public.ai_usage_start($1, 'controllo')", [who.id], /permission denied/);
        await db.fails("select public.ai_usage_finish($1, true)", [gate.id], /permission denied/);
        await db.fails("insert into public.ai_usage (user_id, feature) values ($1, 'controllo')", [who.id], /permission denied/);
        await db.fails("delete from public.ai_usage", [], /permission denied/);
        await db.fails("update public.ai_usage set cost_eur = 0", [], /permission denied/);
      }
      await db.as("anon");
      await db.fails("select public.ai_usage_start(gen_random_uuid(), 'controllo')", [], /permission denied/);
      await db.fails("select * from public.ai_usage", [], /permission denied/);
    }));

  it("ognuno legge solo i propri consumi, l'admin tutti", () =>
    withDb(async (db) => {
      const a = await db.user("autore");
      const b = await db.user("revisore");
      const admin = await db.user("admin");
      await start(db, a, "controllo");
      await start(db, b, "revisione");
      await db.as(a);
      expect(await db.q("select user_id from public.ai_usage")).toEqual([{ user_id: a.id }]);
      await db.as(admin);
      expect(await db.q("select * from public.ai_usage")).toHaveLength(2);
    }));

  it("il costo si calcola col prezzo del modello usato, o con quello di 'altri modelli'", () =>
    withDb(async (db) => {
      const u = await db.user("revisore");
      await db.as("system");
      await db.q("update public.ai_model_prices set input_eur = 1, output_eur = 3 where model = 'mistral-large-latest'");
      await db.q("update public.ai_model_prices set input_eur = 10, output_eur = 10, audio_minute_eur = 0.6 where model = '*'");
      await db.q("update public.ai_model_prices set audio_minute_eur = 0.006 where model = 'voxtral-mini-transcribe-3'");

      const r = await start(db, u, "revisione");
      await finish(db, r.id!, "mistral-large-latest", 1_000_000, 500_000);
      const x = await start(db, u, "controllo");
      await finish(db, x.id!, "modello-nuovo", 100_000, 0);
      const d = await start(db, u, "dettatura");
      await finish(db, d.id!, "voxtral-mini-transcribe-3", 0, 0, 120);

      await db.as("system");
      const rows = await db.q<{ id: string; status: string; cost_eur: string }>(
        "select id, status, cost_eur from public.ai_usage order by id",
      );
      expect(rows.map((r) => [r.status, Number(r.cost_eur)])).toEqual([
        ["ok", 2.5],
        ["ok", 1],
        ["ok", 0.012],
      ]);
      // Una riga chiusa non si riapre né si cambia.
      await finish(db, r.id!, "mistral-large-latest", 0, 0);
      await db.as("system");
      expect(Number((await db.one<{ cost_eur: string }>("select cost_eur from public.ai_usage where id = $1", [r.id])).cost_eur)).toBe(2.5);
    }));

  it("limite giornaliero per persona: oltre, la richiesta è bloccata e registrata", () =>
    withDb(async (db) => {
      await setLimits(db, { daily_checks: 2 });
      const a = await db.user("autore");
      const b = await db.user("autore");
      expect((await start(db, a, "controllo")).ok).toBe(true);
      expect((await start(db, a, "controllo")).ok).toBe(true);
      const third = await start(db, a, "controllo");
      expect(third.ok).toBe(false);
      expect(third.message).toMatch(/Hai usato tutti i controlli IA di oggi \(2\)/);
      // Le richieste bloccate non consumano il limite degli altri né il proprio.
      expect((await start(db, b, "controllo")).ok).toBe(true);
      // Le altre funzioni hanno il loro limite.
      expect((await start(db, a, "revisione")).ok).toBe(true);
      await db.as("system");
      expect(await db.q("select status from public.ai_usage where user_id = $1 and status = 'blocked'", [a.id])).toHaveLength(1);
    }));

  it("dettatura: limite in minuti di audio", () =>
    withDb(async (db) => {
      await setLimits(db, { daily_dictation_minutes: 2 });
      const a = await db.user("autore");
      const first = await start(db, a, "dettatura");
      await finish(db, first.id!, "voxtral-mini-transcribe-3", 0, 0, 90);
      const second = await start(db, a, "dettatura");
      expect(second.ok).toBe(true);
      await finish(db, second.id!, "voxtral-mini-transcribe-3", 0, 0, 40);
      const third = await start(db, a, "dettatura");
      expect(third.ok).toBe(false);
      expect(third.message).toMatch(/minuti di dettatura di oggi \(2\)/);
    }));

  it("tetto mensile: raggiunto (o a zero) ferma tutti", () =>
    withDb(async (db) => {
      await setLimits(db, { monthly_cap_eur: 1 });
      const a = await db.user("autore");
      const b = await db.user("revisore");
      const g = await start(db, a, "revisione");
      await finish(db, g.id!, "mistral-large-latest", 0, 1_000_000); // 2,10 euro
      const blocked = await start(db, b, "controllo");
      expect(blocked.ok).toBe(false);
      expect(blocked.message).toMatch(/tetto di spesa mensile \(1\.00 euro\)/);

      await setLimits(db, { monthly_cap_eur: 0 });
      expect((await start(db, b, "dettatura")).message).toMatch(/in pausa/);

      await setLimits(db, { monthly_cap_eur: 50 });
      expect((await start(db, b, "controllo")).ok).toBe(true);
    }));

  it("i consumi dei mesi passati non contano per il tetto né per i limiti di oggi", () =>
    withDb(async (db) => {
      await setLimits(db, { monthly_cap_eur: 1, daily_checks: 1 });
      const a = await db.user("autore");
      const g = await start(db, a, "controllo");
      await finish(db, g.id!, "mistral-medium-latest", 0, 1_000_000);
      await db.as("system");
      await db.q("update public.ai_usage set created_at = now() - interval '40 days'");
      expect((await start(db, a, "controllo")).ok).toBe(true);
    }));

  it("limiti e prezzi: li legge e li cambia solo l'admin", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      for (const role of ["autore", "revisore", "staff"] as const) {
        const u = await db.user(role);
        await db.as(u);
        expect(await db.q("select * from public.ai_settings")).toHaveLength(0);
        expect(await db.q("select * from public.ai_model_prices")).toHaveLength(0);
        expect(await db.q("update public.ai_settings set monthly_cap_eur = 1000 returning id")).toHaveLength(0);
        await db.fails("insert into public.ai_model_prices (model) values ('gratis')", [], /row-level security/);
        await db.fails("select public.admin_ai_usage_report()", [], /Solo un amministratore/);
      }
      await db.as("anon");
      await db.fails("select * from public.ai_settings", [], /permission denied/);

      await db.as(admin);
      const [row] = await db.q<{ updated_by: string }>(
        "update public.ai_settings set monthly_cap_eur = 35 returning updated_by",
      );
      expect(row.updated_by).toBe(admin.id);
      await db.fails("update public.ai_settings set monthly_cap_eur = -1", [], /check constraint/);
      await db.q("insert into public.ai_model_prices (model, input_eur, output_eur) values ('  mistral-small-latest ', 0.1, 0.3)");
      expect(await db.q("select model from public.ai_model_prices where model = 'mistral-small-latest'")).toHaveLength(1);
      // La riga "altri modelli" non si cancella.
      expect(await db.q("delete from public.ai_model_prices where model = '*' returning model")).toHaveLength(0);
    }));

  it("riepilogo per l'admin: totali, per persona, ultimi usi", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      const a = await db.user("autore", { display_name: "Anna" });
      const g = await start(db, a, "controllo");
      await finish(db, g.id!, "mistral-medium-latest", 1_000_000, 0);
      await setLimits(db, { daily_reviews: 0 });
      await start(db, a, "revisione");
      await db.as(admin);
      const { report } = await db.one<{ report: Record<string, unknown> }>("select public.admin_ai_usage_report() as report");
      expect(Number(report.month_cost)).toBe(1.5);
      expect(report.month_calls).toBe(1);
      expect(report.month_blocked).toBe(1);
      const perUser = report.per_user as { user_id: string; checks: number; blocked: number }[];
      expect(perUser).toHaveLength(1);
      expect(perUser[0]).toMatchObject({ user_id: a.id, checks: 1, blocked: 1 });
      expect(report.latest as unknown[]).toHaveLength(2);
    }));
});
