// Elenco delle fonti (bloccate / da segnalare) e controllo dei link
// (migrazione 20261206230000_source_reliability.sql).
import { describe, expect, it } from "vitest";
import { LONG_TEXT, withDb, type Db, type User } from "./helpers";

async function addSource(db: Db, admin: User, domain: string, level: "blocca" | "segnala", reason = "Motivo di prova") {
  await db.as(admin);
  await db.q("insert into public.source_domains (domain, level, reason) values ($1, $2, $3)", [domain, level, reason]);
}

describe("elenco delle fonti: permessi", () => {
  it("solo l'admin aggiunge, cambia e toglie; chi scrive legge", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      const autore = await db.user("autore");
      const revisore = await db.user("revisore");
      const staff = await db.user("staff");
      await addSource(db, admin, "bufale.example", "blocca", "  Sito di bufale  ");

      for (const who of [autore, revisore]) {
        await db.as(who);
        expect(await db.q("select domain, level, reason from public.source_domains")).toEqual([
          { domain: "bufale.example", level: "blocca", reason: "Sito di bufale" },
        ]);
        await db.fails("insert into public.source_domains (domain, level, reason) values ('x.example', 'segnala', 'motivo')");
        await db.as(who);
        expect(await db.q("update public.source_domains set level = 'segnala' returning domain")).toEqual([]);
        expect(await db.q("delete from public.source_domains returning domain")).toEqual([]);
      }
      await db.as(staff);
      expect(await db.q("select * from public.source_domains")).toEqual([]);
      await db.as("anon");
      await db.fails("select * from public.source_domains", [], /permission denied/);

      await db.as(admin);
      await db.q("update public.source_domains set level = 'segnala', reason = 'Ora solo avviso'");
      const row = await db.one<{ level: string; updated_by: string }>("select level, updated_by from public.source_domains");
      expect(row).toEqual({ level: "segnala", updated_by: admin.id });
      // Il dominio non si cambia: si toglie e si aggiunge.
      await db.fails("update public.source_domains set domain = 'altro.example'", [], /permission denied/);
      await db.as(admin);
      expect(await db.q("delete from public.source_domains returning domain")).toHaveLength(1);
    }));

  it("dominio scritto bene e motivo obbligatorio", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      await db.as(admin);
      for (const domain of ["Bufale.example", "https://bufale.example", "localhost", "a..b", ""]) {
        await db.fails("insert into public.source_domains (domain, level, reason) values ($1, 'blocca', 'motivo')", [domain]);
      }
      await db.fails("insert into public.source_domains (domain, level, reason) values ('ok.example', 'blocca', '  ')");
      await db.fails("insert into public.source_domains (domain, level, reason) values ('ok.example', 'vietata', 'motivo')");
    }));
});

describe("domini citati da un testo (uguale a src/lib/sources/domains.ts)", () => {
  it("normalizza e trova i link anche nell'HTML", () =>
    withDb(async (db) => {
      await db.as("system");
      const rows = await db.q<{ h: string }>("select private.text_hosts($1) as h order by 1", [
        'Vedi https://WWW.Istat.it/dati e <a href="http://user@news.bufale.example:8080/x">qui</a> e https://istat.it.',
      ]);
      expect(rows.map((r) => r.h)).toEqual(["istat.it", "news.bufale.example"]);
    }));
});

describe("fonte bloccata", () => {
  it("l'articolo non va in revisione, anche con il controllo IA superato", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      const autore = await db.user("autore");
      await addSource(db, admin, "bufale.example", "blocca", "Sito di bufale");
      const id = await db.draft(autore, "Titolo", `${LONG_TEXT} fonte: https://www.news.bufale.example/articolo`);
      await db.aiCheck(autore, id, "pass");
      await db.as(autore);
      await db.fails(
        "select public.submit_post($1)",
        [id],
        /fonte bloccata dalla redazione: bufale\.example \(motivo: Sito di bufale\)/,
      );
      expect(await db.status(id)).toBe("draft");
    }));

  it("un nome simile non è bloccato; una fonte da segnalare non blocca", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      const autore = await db.user("autore");
      await addSource(db, admin, "bufale.example", "blocca");
      await addSource(db, admin, "blog.example", "segnala");
      const id = await db.draft(autore, "Titolo", `${LONG_TEXT} https://nobufale.example/x https://blog.example/y`);
      await db.aiCheck(autore, id, "pass");
      await db.as(autore);
      await db.q("select public.submit_post($1)", [id]);
      expect(await db.status(id)).toBe("pending");
    }));

  it("bloccata dopo l'invio: il revisore non può pubblicare, può rimandare", () =>
    withDb(async (db) => {
      const admin = await db.user("admin");
      const autore = await db.user("autore");
      const revisore = await db.user("revisore");
      const id = await db.draft(autore, "Titolo", `${LONG_TEXT} https://bufale.example/x`);
      await db.aiCheck(autore, id, "pass");
      await db.as(autore);
      await db.q("select public.submit_post($1)", [id]);
      await addSource(db, admin, "bufale.example", "blocca", "Sito di bufale");

      for (const who of [revisore, admin]) {
        await db.as(who);
        await db.fails("select public.approve_post($1, '')", [id], /Non si può pubblicare/);
      }
      expect(await db.status(id)).toBe("pending");
      await db.as(revisore);
      await db.q("select public.request_changes($1, 'Cambia la fonte')", [id]);
      expect(await db.status(id)).toBe("draft");
    }));
});

describe("controllo dei link", () => {
  it("scrive solo il server; leggono autore e revisori, non gli altri autori", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const altro = await db.user("autore");
      const revisore = await db.user("revisore");
      const id = await db.draft(autore);

      await db.as(autore);
      await db.fails("insert into public.post_link_checks (post_id, results) values ($1, '[]')", [id], /permission denied/);

      await db.as("service");
      await db.q("insert into public.post_link_checks (post_id, created_by, results) values ($1, $2, $3)", [
        id,
        autore.id,
        JSON.stringify([{ url: "https://x.example", status: "broken" }]),
      ]);
      // L'impronta del testo la calcola il database.
      await db.as("system");
      const { ok } = await db.one<{ ok: boolean }>(
        "select content_hash = private.post_content_hash(post_id) as ok from public.post_link_checks",
      );
      expect(ok).toBe(true);

      await db.as(autore);
      expect(await db.q("select id from public.post_link_checks")).toHaveLength(1);
      await db.fails("update public.post_link_checks set results = '[]'", [], /permission denied/);
      await db.as(revisore);
      expect(await db.q("select id from public.post_link_checks")).toHaveLength(1);
      await db.as(altro);
      expect(await db.q("select id from public.post_link_checks")).toHaveLength(0);
      await db.as("service");
      await db.fails("insert into public.post_link_checks (post_id, results) values ($1, '{}')", [id], /check/);
    }));

  it("le fonti deboli del primo filtro si salvano sul controllo", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const id = await db.draft(autore);
      await db.as("service");
      await db.q("insert into public.post_ai_checks (post_id, verdict, weak_sources) values ($1, 'pass', $2)", [
        id,
        JSON.stringify([{ id: "w1", motivo: "perché" }]),
      ]);
      await db.as(autore);
      const { weak_sources } = await db.one<{ weak_sources: unknown[] }>("select weak_sources from public.post_ai_checks");
      expect(weak_sources).toHaveLength(1);
    }));
});
