// Categorie e tag degli articoli: chi può sceglierli, limiti, tag nuovi,
// conteggi dei termini.
import { describe, expect, it } from "vitest";
import { withDb, type Db } from "./helpers";

async function category(db: Db, name: string) {
  await db.as("system");
  const slug = name.toLowerCase();
  return Number(
    (await db.one<{ id: string }>(
      "insert into public.terms (taxonomy, name, slug) values ('category', $1, $2) returning id",
      [name, slug],
    )).id,
  );
}

const tags = (...names: string[]) => JSON.stringify(names.map((n) => ({ name: n, slug: n.toLowerCase().replace(/ /g, "-") })));

async function termsOf(db: Db, postId: number) {
  await db.as("system");
  return db.q<{ taxonomy: string; slug: string }>(
    "select t.taxonomy, t.slug from public.post_terms pt join public.terms t on t.id = pt.term_id where pt.post_id = $1 order by pt.term_order",
    [postId],
  );
}

describe("categorie e tag", () => {
  it("l'autore sceglie categorie e tag sulla sua bozza, anche nuovi", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const cat = await category(db, "Europa");
      const id = await db.draft(autore);
      await db.as(autore);
      await db.q("select public.set_post_terms($1, $2, $3)", [id, [cat], tags("Ucraina", "Parlamento Europeo")]);
      expect(await termsOf(db, id)).toEqual([
        { taxonomy: "category", slug: "europa" },
        { taxonomy: "post_tag", slug: "ucraina" },
        { taxonomy: "post_tag", slug: "parlamento-europeo" },
      ]);
    }));

  it("un tag già esistente si riusa, non si duplica; il nuovo giro sostituisce", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const id = await db.draft(autore);
      await db.as(autore);
      await db.q("select public.set_post_terms($1, '{}', $2)", [id, tags("Ucraina")]);
      await db.q("select public.set_post_terms($1, '{}', $2)", [id, tags("Ucraina", "Clima")]);
      await db.q("select public.set_post_terms($1, '{}', $2)", [id, tags("Clima")]);
      expect((await termsOf(db, id)).map((t) => t.slug)).toEqual(["clima"]);
      await db.as("system");
      expect(await db.q("select 1 from public.terms where slug = 'ucraina'")).toHaveLength(1);
    }));

  it("categorie inesistenti, troppe scelte e tag non validi sono rifiutati", () =>
    withDb(async (db) => {
      const autore = await db.user("autore");
      const cats = [await category(db, "A"), await category(db, "B"), await category(db, "C"), await category(db, "D")];
      const id = await db.draft(autore);
      await db.as(autore);
      await db.fails("select public.set_post_terms($1, $2, '[]')", [id, [999999]], /Categoria non valida/);
      await db.fails("select public.set_post_terms($1, $2, '[]')", [id, cats], /al massimo 3 categorie/);
      await db.fails("select public.set_post_terms($1, '{}', $2)", [id, tags("a", "b", "cc", "d1", "e1", "f1", "g1", "h1", "i1")], /al massimo 8 tag/);
      await db.fails("select public.set_post_terms($1, '{}', $2)", [id, JSON.stringify([{ name: "Ok", slug: "NON valido" }])], /Tag non valido/);
      // una "categoria" che in realtà è un tag non vale
      await db.q("select public.set_post_terms($1, '{}', $2)", [id, tags("Clima")]);
      await db.as("system");
      const tagId = Number((await db.one<{ id: string }>("select id from public.terms where slug = 'clima'")).id);
      await db.as(autore);
      await db.fails("select public.set_post_terms($1, $2, '[]')", [id, [tagId]], /Categoria non valida/);
    }));

  it("un altro autore non può toccare la bozza; l'autore non tocca un articolo in revisione", () =>
    withDb(async (db) => {
      const a = await db.user("autore");
      const b = await db.user("autore");
      const id = await db.draft(a);
      await db.as(b);
      await db.fails("select public.set_post_terms($1, '{}', $2)", [id, tags("Clima")], /Non puoi cambiare/);
      const pend = await db.pending(a);
      await db.as(a);
      await db.fails("select public.set_post_terms($1, '{}', $2)", [pend, tags("Clima")], /Non puoi cambiare/);
    }));

  it("il revisore sceglie sugli articoli in revisione di altri, non sui propri", () =>
    withDb(async (db) => {
      const a = await db.user("autore");
      const r = await db.user("revisore");
      const pend = await db.pending(a);
      await db.as(r);
      await db.q("select public.set_post_terms($1, '{}', $2)", [pend, tags("Clima")]);
      expect(await termsOf(db, pend)).toHaveLength(1);
      const own = await db.pending(r);
      await db.as(r);
      await db.fails("select public.set_post_terms($1, '{}', $2)", [own, tags("Clima")], /Non puoi cambiare/);
    }));

  it("anonimi e utenti senza ruolo non possono chiamarla; il server sì", () =>
    withDb(async (db) => {
      const a = await db.user("autore");
      const nuovo = await db.user("pending");
      const id = await db.draft(a);
      await db.as("anon");
      await db.fails("select public.set_post_terms($1, '{}', $2)", [id, tags("Clima")]);
      await db.as(nuovo);
      await db.fails("select public.set_post_terms($1, '{}', $2)", [id, tags("Clima")], /Non puoi cambiare/);
      await db.as("service");
      await db.q("select public.set_post_terms($1, '{}', $2)", [id, tags("Clima")]);
      expect(await termsOf(db, id)).toHaveLength(1);
    }));

  it("il conteggio dei termini segue la pubblicazione", () =>
    withDb(async (db) => {
      const a = await db.user("autore");
      const r = await db.user("revisore");
      const cat = await category(db, "Ambiente");
      const pend = await db.pending(a);
      await db.as(r);
      await db.q("select public.set_post_terms($1, $2, $3)", [pend, [cat], tags("Clima")]);
      await db.as("system");
      const count = async (slug: string) => Number((await db.one<{ count: string }>("select count from public.terms where slug = $1", [slug])).count);
      expect(await count("ambiente")).toBe(0);
      await db.as(r);
      await db.q("select public.approve_post($1)", [pend]);
      expect(await count("ambiente")).toBe(1);
      expect(await count("clima")).toBe(1);
    }));
});
