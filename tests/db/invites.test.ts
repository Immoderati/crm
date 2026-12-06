// Inviti: solo l'admin li crea, valgono 48 ore e una volta sola.
import { describe, expect, it } from "vitest";
import { withDb, type Db, type User } from "./helpers";

async function invite(db: Db, admin: User, role = "autore", email: string | null = null) {
  await db.as(admin);
  const { token } = await db.one<{ token: string }>(
    "select public.admin_create_invite($1::public.app_role, 'Mario Rossi', $2) as token",
    [role, email],
  );
  return token;
}

describe("inviti", () => {
  it("solo l'admin crea e vede gli inviti", () =>
    withDb(async (db) => {
      for (const role of ["autore", "revisore", "staff", "pending"] as const) {
        const u = await db.user(role);
        await db.as(u);
        await db.fails("select public.admin_create_invite('autore', 'X', null)", [], /Solo un amministratore/);
        await db.fails("select * from public.admin_list_invites()", [], /Solo un amministratore/);
      }
      const admin = await db.user("admin");
      await invite(db, admin);
      const autore = await db.user("autore");
      await db.as(autore);
      expect(await db.q("select * from public.invites")).toHaveLength(0);
      await db.as("anon");
      await db.fails("select public.admin_create_invite('autore', 'X', null)", [], /permission denied/);
      expect(await db.q("select * from public.invites")).toHaveLength(0);
    }));

  it("nel database c'è solo l'impronta del codice, non il codice", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      const token = await invite(db, admin);
      expect(token).toMatch(/^[0-9a-f]{64}$/);
      await db.as("system");
      expect(await db.q("select 1 from public.invites where token_hash = $1", [token])).toHaveLength(0);
    }));

  it("chi apre il link (anche senza accesso) vede l'invito valido", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      const token = await invite(db, admin, "revisore");
      await db.as("anon");
      const info = await db.one<{ role: string; invitee_name: string }>("select * from public.invite_info($1)", [token]);
      expect(info.role).toBe("revisore");
      expect(info.invitee_name).toBe("Mario Rossi");
      expect(await db.q("select * from public.invite_info('codice-inventato')")).toHaveLength(0);
    }));

  it("l'invitato riceve il ruolo scelto e l'invito si consuma (uso singolo)", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      const token = await invite(db, admin, "revisore");
      const nuovo = await db.user("pending", { invite_token: token, first_name: "Mario", last_name: "Rossi" });

      await db.as("system");
      const profile = await db.one<{ role: string; display_name: string; invited_by: string }>(
        "select role::text, display_name, invited_by from public.profiles where id = $1",
        [nuovo.id],
      );
      expect(profile).toEqual({ role: "revisore", display_name: "Mario Rossi", invited_by: admin.id });

      // Il secondo uso dello stesso link fallisce e non crea l'account.
      await db.fails(
        "insert into auth.users (email, raw_user_meta_data) values ('altro@test.local', $1)",
        [{ invite_token: token }],
        /Invito non valido o scaduto/,
      );
      await db.as("anon");
      expect(await db.q("select * from public.invite_info($1)", [token])).toHaveLength(0);
    }));

  it("un invito scaduto non vale e viene cancellato", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      const token = await invite(db, admin);
      await db.as("system");
      await db.q("update public.invites set expires_at = now() - interval '1 minute'");

      await db.as("anon");
      expect(await db.q("select * from public.invite_info($1)", [token])).toHaveLength(0);
      await db.as("system");
      await db.fails(
        "insert into auth.users (email, raw_user_meta_data) values ('tardi@test.local', $1)",
        [{ invite_token: token }],
        /Invito non valido o scaduto/,
      );

      await db.as(admin);
      expect(await db.q("select * from public.admin_list_invites()")).toHaveLength(0);
      await db.as("system");
      expect(await db.q("select * from public.invites")).toHaveLength(0);
    }));

  it("scade dopo 48 ore", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      await invite(db, admin);
      await db.as("system");
      const { hours } = await db.one<{ hours: string }>(
        "select round(extract(epoch from expires_at - created_at) / 3600) as hours from public.invites",
      );
      expect(Number(hours)).toBe(48);
    }));

  it("un invito per una email precisa non vale per un'altra", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      const token = await invite(db, admin, "autore", "giusta@test.local");
      await db.as("system");
      await db.fails(
        "insert into auth.users (email, raw_user_meta_data) values ('sbagliata@test.local', $1)",
        [{ invite_token: token }],
        /per un'altra email/,
      );
      const ok = await db.user("pending", { invite_token: token }, "Giusta@Test.local");
      const { role } = await db.one<{ role: string }>("select role::text from public.profiles where id = $1", [ok.id]);
      expect(role).toBe("autore");
    }));

  it("chi si registra senza invito resta 'in attesa'", () =>
    withDb(async (db) => {
      await db.as("system");
      await db.q("insert into auth.users (id, email) values (gen_random_uuid(), 'libero@test.local')");
      const { role } = await db.one<{ role: string }>(
        "select p.role::text from public.profiles p join auth.users u on u.id = p.id where u.email = 'libero@test.local'",
      );
      expect(role).toBe("pending");
    }));

  it("non si crea un invito per il ruolo 'in attesa' né senza nome", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      await db.as(admin);
      await db.fails("select public.admin_create_invite('pending', 'X', null)", [], /Scegli il ruolo/);
      await db.fails("select public.admin_create_invite('autore', '  ', null)", [], /Scrivi il nome/);
      await db.fails("select public.admin_create_invite('autore', 'X', 'non-una-email')", [], /email non è valida/);
    }));
});
