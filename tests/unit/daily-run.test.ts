// Articolo del giorno, da capo a fondo (src/lib/daily/run.ts) con database,
// feed e Mistral finti: nessuna rete, nessuna chiave vera.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  rpcs: [] as { name: string; args: Row }[],
}));

vi.mock("@/lib/supabase/admin", () => {
  type Q = {
    select: () => Q; eq: (c: string, v: unknown) => Q; not: () => Q; in: () => Q; gte: () => Q; order: () => Q; limit: () => Q;
    maybeSingle: () => Promise<{ data: Row | null; error: null }>;
    single: () => Promise<{ data: Row | null; error: { message: string } | null }>;
    insert: (r: Row) => Q;
    then: (f: (v: { data: Row[]; error: null }) => unknown) => unknown;
  };
  const from = (table: string) => {
    const filters: [string, unknown][] = [];
    let inserted: Row | null = null;
    const rows = () => (db.tables[table] ??= []).filter((r) => filters.every(([c, v]) => r[c] === v));
    const q: Q = {
      select: () => q,
      eq: (c, v) => (filters.push([c, v]), q),
      not: () => q,
      in: () => q,
      gte: () => q,
      order: () => q,
      limit: () => q,
      maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
      single: async () => ({ data: inserted ?? rows()[0] ?? null, error: null }),
      insert: (r) => {
        inserted = { id: (db.tables[table] ??= []).length + 1, ...r };
        db.tables[table].push(inserted);
        return q;
      },
      then: (f) => f({ data: rows(), error: null }),
    };
    return q;
  };
  return {
    createAdminClient: () => ({
      from,
      rpc: async (name: string, args: Row) => {
        db.rpcs.push({ name, args });
        return name === "ai_usage_start" ? { data: { ok: true, id: 7 }, error: null } : { data: null, error: null };
      },
    }),
  };
});

import { runDailyArticle } from "@/lib/daily/run";
import { mockMistral, withKey, type FakeCall } from "./mistral-mock";

const NOW = new Date("2026-12-17T06:00:00Z");
const rssItem = (n: number, host: string, path: string) =>
  `<item><title>Notizia ${path}${n} sul vertice europeo</title><link>https://${host}/${path}${n}</link>` +
  `<description>Sommario ${n}</description><pubDate>Thu, 17 Dec 2026 0${n % 6}:00:00 GMT</pubDate></item>`;
const feedXml = (host: string, path: string) =>
  `<rss><channel>${Array.from({ length: 5 }, (_, i) => rssItem(i + 1, host, path)).join("")}</channel></rss>`;
const ARTICLE_HTML = (txt: string) => `<html><article><p>${txt}</p></article></html>`;
const PARA = "Il vertice europeo ha approvato un pacchetto di misure per sostenere Kyiv e la crescita del continente.";

function route(call: { url: string }) {
  const u = call.url;
  if (u.includes("trends.google.com")) return new Response("<rss><channel><item><title>Vertice Ue</title></item></channel></rss>");
  if (u.includes("ansa.it") && u.endsWith(".xml")) return new Response(feedXml("www.ansa.it", `n${u.match(/notizie\/(\w+)\//)?.[1]}`));
  if (u.includes("feeds.bbci.co.uk")) return new Response(feedXml("www.bbc.com", "b"));
  if (/\/(n|b)[a-z]*\d$/.test(u)) return new Response(ARTICLE_HTML(PARA));
  return new Response("", { status: 500 });
}

const words = (n: number) => Array.from({ length: n }, (_, i) => ["alfa", "beta", "gamma", "delta"][i % 4]).join(" ");
const article = (urlA: string, urlB: string) => ({
  titolo: "Vertice Ue, nuovo sostegno a Kyiv",
  sommario: "I leader europei hanno approvato un pacchetto di misure.",
  testo: `Il vertice ha approvato le misure (fonte: ANSA, ${urlA}). ${words(320)} (fonte: BBC News, ${urlB}).\n\n## La nostra opinione\n\n${words(320)}`,
});

// Una notizia ANSA, una BBC e un'altra ANSA: due testate diverse.
function pickIds(body: Record<string, unknown>) {
  const text = JSON.stringify(body.messages);
  const id = (outlet: string) => Number(text.match(new RegExp(`\\[(\\d+)\\] ${outlet}`))?.[1]);
  return [id("ANSA"), id("BBC News")];
}

let calls: { url: string; body: Record<string, unknown> }[];
function setup(writer: (n: number) => unknown, proofreader: () => unknown = () => ({ correzioni: [] })) {
  let writes = 0;
  const m = mockMistral((c: FakeCall) => {
    if (c.url.includes("mistral")) {
      const name = ((c.body.response_format as { json_schema: { name: string } }).json_schema.name);
      const content =
        name === "tema_del_giorno"
          ? { tema: "Vertice europeo", motivo: "Importante.", angolo: "Cosa cambia", notizie: pickIds(c.body), trend_usati: ["Vertice Ue"] }
          : name === "filtro_nomi"
            ? { da_controllare: [] }
          : name === "rilettura_articolo"
            ? proofreader()
            : writer(writes++);
      return Response.json({ choices: [{ message: { content: JSON.stringify(content) }, finish_reason: "stop" }], usage: { prompt_tokens: 1000, completion_tokens: 500 } });
    }
    return route(c);
  });
  calls = m.calls;
}

beforeEach(() => {
  db.tables = { authors: [{ id: 9, login: "redazione-ia" }], daily_articles: [], posts: [], post_meta: [], source_domains: [] };
  db.rpcs = [];
  withKey();
  vi.stubEnv("SUPABASE_SECRET_KEY", "finta");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// Gli indirizzi scelti dall'IA sono i primi dell'elenco: li leggo dal prompt.
function urlsFromPrompt() {
  const write = calls.find((c) => JSON.stringify(c.body).includes("articolo_del_giorno"));
  const text = JSON.stringify(write?.body.messages);
  return [...text.matchAll(/Indirizzo: (https?:\/\/[^\s\\]+)/g)].map((m) => m[1]);
}

describe("articolo del giorno", () => {
  it("scrive l'articolo e lo mette in revisione come bozza della Redazione IA", async () => {
    setup(() => {
      const [a, b] = urlsFromPrompt();
      return article(a, b);
    });
    const r = await runDailyArticle(NOW);
    expect(r.message).toMatch(/^Articolo in revisione/);
    expect(r.status).toBe("ok");
    // Large 4 non accetta "none": si chiede un ragionamento basso, senza ritentativi
    const mistralCalls = calls.filter((c) => c.url.includes("mistral"));
    expect(mistralCalls.length).toBeGreaterThan(1);
    expect(mistralCalls.every((c) => c.body.reasoning_effort === "low")).toBe(true);
    const post = db.tables.posts[0];
    expect(post).toMatchObject({ status: "pending", author_id: 9, post_type: "post" });
    expect(db.tables.post_meta[0]).toMatchObject({ meta_key: "_ai_generated" });
    const log = db.tables.daily_articles[0];
    expect(log).toMatchObject({ status: "ok", topic: "Vertice europeo", day: "2026-12-17" });
    expect((log.sources as unknown[]).length).toBe(2);
    // consumi registrati con funzione e senza persona
    expect(db.rpcs.find((x) => x.name === "ai_usage_start")?.args).toMatchObject({ p_user: null, p_feature: "articolo_giornaliero" });
    expect(db.rpcs.find((x) => x.name === "ai_usage_finish")?.args).toMatchObject({ p_ok: true });
  });

  it("toglie i parametri di tracciamento, cita una volta per paragrafo e applica le correzioni sicure", async () => {
    setup(
      () => {
        const [a, b] = urlsFromPrompt();
        const cit = `(fonte: ANSA, ${a}?utm_source=x&utm_medium=rss)`;
        return {
          ...article(a, b),
          testo: `Il vertice ha concluded i lavori. ${cit} Ha deciso nuove misure. ${cit} Poi basta. ${cit} ${words(300)} (fonte: BBC News, ${b}).\n\n## La nostra opinione\n\n${words(320)}`,
        };
      },
      () => ({
        correzioni: [
          { trova: "concluded i lavori", sostituisci: "concluso i lavori", motivo: "inglese" },
          { trova: "nuove misure", sostituisci: "misure per 99 miliardi", motivo: "numero inventato" },
        ],
      }),
    );
    const r = await runDailyArticle(NOW);
    expect(r.status).toBe("ok");
    const text = String(db.tables.posts[0].content);
    expect(text).not.toContain("utm_");
    expect(text).toContain("concluso i lavori");
    expect(text).not.toContain("99 miliardi");
    expect(text.match(/\(fonte: ANSA/g)).toHaveLength(1);
  });

  it("se la rilettura non riesce l'articolo parte lo stesso", async () => {
    let first = true;
    setup(
      () => {
        const [a, b] = urlsFromPrompt();
        return article(a, b);
      },
      () => {
        if (first) { first = false; throw new Error("giù"); }
        return {};
      },
    );
    const r = await runDailyArticle(NOW);
    expect(r.status).toBe("ok");
  });

  it("senza linea editoriale salvata usa il testo di riserva; con una salvata vale solo quella", async () => {
    const run = async () => {
      setup(() => {
        const [a, b] = urlsFromPrompt();
        return article(a, b);
      });
      await runDailyArticle(NOW);
      return JSON.stringify(calls.find((c) => JSON.stringify(c.body).includes("articolo_del_giorno"))?.body.messages);
    };
    expect(await run()).toContain("testo di riserva");
    db.tables = { ...db.tables, posts: [], post_meta: [], daily_articles: [], editorial_guidelines: [{ id: 3, content: "LINEA DEL PROPRIETARIO" }] };
    const withLine = await run();
    expect(withLine).toContain("LINEA DEL PROPRIETARIO");
    expect(withLine).toContain("versione n. 3");
    expect(withLine).not.toContain("testo di riserva");
  });

  it("assegna categorie e tag: solo categorie che esistono, tag esistenti col loro nome", async () => {
    db.tables.terms = [
      { id: 1, taxonomy: "category", name: "Europa", slug: "europa" },
      { id: 2, taxonomy: "category", name: "Ambiente", slug: "ambiente" },
      { id: 3, taxonomy: "post_tag", name: "Ucraina", slug: "ucraina" },
    ];
    setup(() => {
      const [a, b] = urlsFromPrompt();
      return { ...article(a, b), categorie: ["europa", "Inventata", "Europa"], tag: ["#ucraina", "Vertice di Bruxelles", "Ucraina"] };
    });
    const r = await runDailyArticle(NOW);
    expect(r.status).toBe("ok");
    const call = db.rpcs.find((x) => x.name === "set_post_terms");
    expect(call?.args).toEqual({
      p_post_id: db.tables.posts[0].id,
      p_category_ids: [1],
      p_tags: [
        { name: "Ucraina", slug: "ucraina" },
        { name: "Vertice di Bruxelles", slug: "vertice-di-bruxelles" },
      ],
    });
    // l'elenco delle categorie arriva all'IA
    const write = calls.find((c) => JSON.stringify(c.body).includes("articolo_del_giorno"));
    expect(JSON.stringify(write?.body.messages)).toContain("- Ambiente");
  });

  it("se l'IA inventa un indirizzo riprova una volta; se sbaglia ancora non salva nulla", async () => {
    setup(() => article("https://finto.example/a", "https://finto.example/b"));
    const r = await runDailyArticle(NOW);
    expect(r.status).toBe("failed");
    expect(db.tables.posts).toHaveLength(0);
    expect(db.tables.daily_articles[0]).toMatchObject({ status: "failed" });
    expect(calls.filter((c) => JSON.stringify(c.body).includes("articolo_del_giorno"))).toHaveLength(2);
    expect(db.rpcs.find((x) => x.name === "ai_usage_finish")?.args).toMatchObject({ p_ok: false });
  });

  it("al secondo tentativo accetta la correzione", async () => {
    setup((n) => {
      const [a, b] = urlsFromPrompt();
      return n === 0 ? article("https://finto.example/a", b) : article(a, b);
    });
    const r = await runDailyArticle(NOW);
    expect(r.status).toBe("ok");
  });

  it("non ne scrive un secondo nello stesso giorno", async () => {
    setup(() => ({}));
    db.tables.daily_articles.push({ id: 1, day: "2026-12-17", status: "ok", post_id: 5 });
    const r = await runDailyArticle(NOW);
    expect(r).toMatchObject({ status: "skipped", postId: 5 });
    expect(calls).toHaveLength(0);
  });

  it("senza chiave dell'IA non parte e non consuma", async () => {
    setup(() => ({}));
    vi.stubEnv("MISTRAL_API_KEY", "");
    const r = await runDailyArticle(NOW);
    expect(r.status).toBe("skipped");
    expect(db.rpcs).toHaveLength(0);
  });

  it("se la scelta del tema fallisce la prima volta riprova", async () => {
    let picks = 0;
    setup(() => {
      const [a, b] = urlsFromPrompt();
      return article(a, b);
    });
    const real = vi.mocked(globalThis.fetch);
    vi.stubGlobal("fetch", async (u: string | URL | Request, init?: RequestInit) => {
      if (String(init?.body ?? "").includes("tema_del_giorno") && picks++ === 0) {
        return Response.json({ choices: [{ message: { content: "" }, finish_reason: "length" }] });
      }
      return real(u, init);
    });
    const r = await runDailyArticle(NOW);
    expect(r.status).toBe("ok");
    expect(picks).toBe(2);
  });
});
