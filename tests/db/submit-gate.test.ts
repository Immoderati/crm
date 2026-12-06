// "Manda in revisione": l'articolo parte solo con un controllo automatico
// valido sul testo attuale, e solo passando da submit_post.
import { describe, expect, it } from "vitest";
import { withDb } from "./helpers";

describe("cancello del controllo automatico", () => {
  it("senza controllo l'articolo non parte", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const id = await db.draft(autore);
      await db.as(autore);
      await db.fails("select public.submit_post($1)", [id], /deve passare il controllo automatico/);
      expect(await db.status(id)).toBe("draft");
    }));

  it("con un controllo fallito l'articolo non parte", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const id = await db.draft(autore);
      await db.aiCheck(autore, id, "fail");
      await db.as(autore);
      await db.fails("select public.submit_post($1)", [id], /problemi da sistemare/);
    }));

  it("un controllo superato non vale più se il testo cambia dopo", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const id = await db.draft(autore);
      await db.aiCheck(autore, id, "pass");
      await db.as(autore);
      await db.q("update public.posts set content = content || ' aggiunta' where id = $1", [id]);
      await db.fails("select public.submit_post($1)", [id], /deve passare il controllo automatico/);
    }));

  it("conta l'ultimo controllo: un 'fail' dopo un 'pass' blocca", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const id = await db.draft(autore);
      await db.aiCheck(autore, id, "pass");
      await db.aiCheck(autore, id, "fail");
      await db.as(autore);
      await db.fails("select public.submit_post($1)", [id], /problemi da sistemare/);
    }));

  it("se l'IA non è attiva o non risponde l'articolo può partire (il revisore lo vede)", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      for (const verdict of ["unavailable", "error"] as const) {
        const id = await db.draft(autore);
        await db.aiCheck(autore, id, verdict);
        await db.as(autore);
        await db.q("select public.submit_post($1)", [id]);
        expect(await db.status(id)).toBe("pending");
      }
    }));

  it("non si può saltare submit_post cambiando lo stato a mano", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const id = await db.draft(autore);
      await db.aiCheck(autore, id, "pass");
      await db.as(autore);
      await db.fails("update public.posts set status = 'pending' where id = $1", [id], /Manda in revisione/);
      // (Il segnale interno "immoderati.submit_post" vive solo dentro la
      // transazione di submit_post: dalle API non si può accendere a mano.)
      expect(await db.status(id)).toBe("draft");
    }));

  it("l'autore non può salvare controlli sulle bozze altrui o su articoli già in revisione", () =>
    withDb(async (db) => {
      const a1 = await db.user("autore");
      const a2 = await db.user("autore");
      const other = await db.draft(a2);
      const pending = await db.pending(a1);
      await db.as(a1);
      await db.fails("insert into public.post_ai_checks (post_id, verdict) values ($1, 'pass')", [other]);
      await db.fails("insert into public.post_ai_checks (post_id, verdict) values ($1, 'pass')", [pending]);
    }));

  it("l'autore non può riscrivere il contenuto di un controllo (solo le sue scelte)", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const id = await db.draft(autore);
      await db.aiCheck(autore, id, "fail");
      await db.as(autore);
      await db.fails("update public.post_ai_checks set suggestions = '[]', summary = 'ok' where post_id = $1", [id], /permission denied/);
      await db.fails("update public.post_ai_checks set content_hash = 'x' where post_id = $1", [id], /permission denied/);
    }));

  it("l'impronta del testo la calcola il database, non chi scrive", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const id = await db.draft(autore);
      await db.as("service");
      await db.q("insert into public.post_ai_checks (post_id, verdict, content_hash) values ($1, 'pass', 'falsa')", [id]);
      const { content_hash } = await db.one<{ content_hash: string }>(
        "select content_hash from public.post_ai_checks where post_id = $1",
        [id],
      );
      expect(content_hash).not.toBe("falsa");
      expect(content_hash).toMatch(/^[0-9a-f]{32}$/);
    }));

  // Falla chiusa (migrazione 20261206203000_ai_checks_server_only): i
  // controlli li scrive solo il server con la chiave segreta. Prima l'autore
  // poteva scriversi un verdetto "pass" falso con chiamate dirette alle API.
  it("l'autore non può inventarsi un controllo superato", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const id = await db.draft(autore);
      await db.as(autore);
      await db.fails("insert into public.post_ai_checks (post_id, verdict, suggestions) values ($1, 'pass', '[]')", [id], /permission denied/);
      await db.fails("select public.submit_post($1)", [id], /deve passare il controllo automatico/);
      expect(await db.status(id)).toBe("draft");
    }));

  it("l'autore non può cambiare un 'fail' in 'pass' né le sue scelte a mano", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const id = await db.draft(autore);
      await db.aiCheck(autore, id, "fail");
      await db.as(autore);
      await db.fails("update public.post_ai_checks set verdict = 'pass', blocking_reasons = '[]' where post_id = $1", [id], /permission denied/);
      await db.fails("update public.post_ai_checks set decisions = '{\"s1\": \"rejected\"}' where post_id = $1", [id], /permission denied/);
      await db.fails("delete from public.post_ai_checks where post_id = $1", [id], /permission denied/);
      await db.fails("select public.submit_post($1)", [id], /problemi da sistemare/);
    }));

  it("neanche un amministratore scrive i controlli dalle API (solo il server)", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      const autore = await db.user("autore");
      const id = await db.draft(autore);
      await db.as(admin);
      await db.fails("insert into public.post_ai_checks (post_id, verdict) values ($1, 'pass')", [id], /permission denied/);
    }));

  it("il server salva e aggiorna i controlli, ma solo sulle bozze", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const id = await db.draft(autore);
      await db.aiCheck(autore, id, "fail");
      await db.as("service");
      await db.q("update public.post_ai_checks set verdict = 'pass', blocking_reasons = '[]' where post_id = $1", [id]);
      await db.as(autore);
      const rows = await db.q<{ verdict: string; created_by: string }>(
        "select verdict, created_by from public.post_ai_checks where post_id = $1",
        [id],
      );
      expect(rows).toEqual([{ verdict: "pass", created_by: autore.id }]);
      await db.q("select public.submit_post($1)", [id]);
      expect(await db.status(id)).toBe("pending");
      await db.as("service");
      await db.fails("insert into public.post_ai_checks (post_id, verdict) values ($1, 'pass')", [id], /solo sulle bozze/);
    }));
});
