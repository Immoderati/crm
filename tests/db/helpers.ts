// Aiuti per i test del database.
// Ogni test gira dentro UNA transazione che alla fine viene annullata:
// i test non si sporcano a vicenda e il database resta vuoto.
import { randomUUID } from "node:crypto";
import pg from "pg";
import { expect } from "vitest";
import { testUrl } from "./config";

export type Role = "pending" | "staff" | "autore" | "revisore" | "admin";
export type User = { id: string; email: string; role: Role };
type Who = User | "anon" | "system" | "service";

// Un testo abbastanza lungo da superare la soglia minima di parole.
export const LONG_TEXT = Array.from({ length: 120 }, (_, i) => `parola${i}`).join(" ");

export class Db {
  private sp = 0;
  constructor(private client: pg.Client) {}

  // Esegue come: un utente (ruolo authenticated + JWT), anon, "service"
  // (ruolo service_role: il server con la chiave segreta, come l'app salva i
  // controlli IA) o "system" (il superutente: come le migrazioni).
  // Gli utenti hanno di default fatto la verifica in due passaggi (aal2);
  // { aal: "aal1" } simula chi è entrato solo con la password.
  async as(who: Who, opts: { aal?: "aal1" | "aal2" } = {}) {
    await this.client.query("reset role");
    if (who === "system" || who === "service") {
      await this.client.query("select set_config('request.jwt.claims', '', true)");
      if (who === "service") await this.client.query("set local role service_role");
      return;
    }
    const claims = who === "anon" ? { role: "anon" } : { sub: who.id, role: "authenticated", email: who.email, aal: opts.aal ?? "aal2" };
    await this.client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await this.client.query(who === "anon" ? "set local role anon" : "set local role authenticated");
  }

  async q<T extends pg.QueryResultRow = Record<string, unknown>>(sql: string, params: unknown[] = []) {
    return (await this.client.query<T>(sql, params)).rows;
  }

  async one<T extends pg.QueryResultRow = Record<string, unknown>>(sql: string, params: unknown[] = []) {
    const rows = await this.q<T>(sql, params);
    expect(rows).toHaveLength(1);
    return rows[0];
  }

  // La query deve fallire (con un messaggio che corrisponde a "match").
  // Usa un savepoint, così la transazione del test continua.
  async fails(sql: string, params: unknown[] = [], match?: RegExp) {
    const name = `sp${++this.sp}`;
    await this.client.query(`savepoint ${name}`);
    let error: Error | null = null;
    try {
      await this.client.query(sql, params);
    } catch (e) {
      error = e as Error;
    }
    await this.client.query(`rollback to savepoint ${name}`);
    expect(error, `doveva fallire: ${sql}`).not.toBeNull();
    if (match) expect(error!.message).toMatch(match);
    return error!;
  }

  // Crea un account (come farebbe Supabase Auth) e gli dà un ruolo.
  async user(role: Role, meta: Record<string, unknown> = {}, email?: string): Promise<User> {
    await this.as("system");
    const id = randomUUID();
    const mail = email ?? `${role}-${id.slice(0, 8)}@test.local`;
    await this.q("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, mail, meta]);
    if (role !== "pending" && !meta.invite_token) {
      await this.q("update public.profiles set role = $2 where id = $1", [id, role]);
    }
    return { id, email: mail, role };
  }

  // Crea una bozza come "who" e ne restituisce l'id.
  async draft(who: User, title = "Titolo di prova", content = LONG_TEXT) {
    await this.as(who);
    const { create_draft } = await this.one<{ create_draft: string }>(
      "select public.create_draft($1, '', $2, 'titolo-di-prova') as create_draft",
      [title, content],
    );
    return Number(create_draft);
  }

  // Salva un controllo IA come fa il server: con la chiave segreta
  // (service_role), a nome dell'autore. Gli utenti non possono scriverli.
  async aiCheck(who: User, postId: number, verdict: "pass" | "fail" | "unavailable" | "error") {
    await this.as("service");
    await this.q("insert into public.post_ai_checks (post_id, verdict, created_by) values ($1, $2, $3)", [postId, verdict, who.id]);
  }

  // Bozza con controllo superato, mandata in revisione.
  async pending(who: User, title = "Titolo di prova") {
    const id = await this.draft(who, title);
    await this.aiCheck(who, id, "pass");
    await this.as(who);
    await this.q("select public.submit_post($1)", [id]);
    return id;
  }

  async status(postId: number) {
    await this.as("system");
    return (await this.one<{ status: string }>("select status from public.posts where id = $1", [postId])).status;
  }
}

// Apre una connessione, esegue il test in una transazione e la annulla.
export async function withDb(fn: (db: Db) => Promise<void>) {
  const client = new pg.Client({ connectionString: testUrl() });
  await client.connect();
  try {
    await client.query("begin");
    await fn(new Db(client));
  } finally {
    await client.query("rollback").catch(() => {});
    await client.end();
  }
}
