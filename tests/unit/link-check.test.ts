// Controllo dei link delle fonti (src/lib/sources/link-check.ts): sicurezza
// (SSRF) e classificazione delle risposte. Niente rete vera: richieste finte,
// e un server locale che il controllo DEVE rifiutare.
import http from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import {
  LIMITI,
  checkLinks,
  checkUrl,
  isPublicAddress,
  linksToCheck,
  makeSafeLookup,
  nodeRequester,
  targetProblem,
  type HeadResponse,
  type Requester,
} from "@/lib/sources/link-check";

// Richieste finte: una risposta (o un errore) per ogni URL e metodo.
function fake(map: Record<string, HeadResponse | Error | ((m: string) => HeadResponse | Error)>) {
  const seen: string[] = [];
  const request: Requester = async (url, method) => {
    seen.push(`${method} ${url.href}`);
    let r = map[url.href];
    if (typeof r === "function") r = r(method);
    if (!r) throw Object.assign(new Error("not found"), { code: "ENOTFOUND" });
    if (r instanceof Error) throw r;
    return r;
  };
  return { request, seen };
}
const ok = { status: 200, location: null };

describe("indirizzi pubblici", () => {
  it.each([
    ["8.8.8.8", true],
    ["151.101.1.140", true],
    ["2a00:1450:4002:80b::200e", true],
    ["127.0.0.1", false],
    ["10.1.2.3", false],
    ["172.16.0.1", false],
    ["172.32.0.1", true],
    ["192.168.1.1", false],
    ["169.254.169.254", false], // metadati del cloud
    ["100.64.0.1", false],
    ["0.0.0.0", false],
    ["224.0.0.1", false],
    ["255.255.255.255", false],
    ["::1", false],
    ["::", false],
    ["::ffff:127.0.0.1", false],
    ["::ffff:8.8.8.8", true],
    ["fe80::1", false],
    ["fd00::1", false],
    ["2001:db8::1", false],
    ["2002:7f00:1::", false],
    ["ff02::1", false],
    ["non-un-ip", false],
  ])("%s → %s", (ip, expected) => {
    expect(isPublicAddress(ip)).toBe(expected);
  });
});

describe("link ammessi", () => {
  it.each([
    ["https://www.istat.it/x", null],
    ["http://istat.it:80/x", null],
    ["ftp://istat.it/x", /http/],
    ["https://user:pw@istat.it/", /utente/],
    ["https://istat.it:8443/", /porta/],
    ["http://127.0.0.1/", /interno/],
    ["http://[::1]/", /interno/],
    ["http://169.254.169.254/latest/meta-data", /interno/],
    ["http://localhost/", /interno/],
    ["http://intranet/", /interno/],
    ["http://server.internal/", /interno/],
  ])("%s", (url, problem) => {
    const p = targetProblem(new URL(url));
    if (problem) expect(p).toMatch(problem);
    else expect(p).toBeNull();
  });
});

describe("risoluzione dei nomi sicura", () => {
  const resolver = (addrs: { address: string; family: number }[]) =>
    ((_h: string, _o: unknown, cb: (e: null, a: typeof addrs) => void) => cb(null, addrs)) as never;

  it("rifiuta se anche un solo indirizzo è privato (DNS che punta alla rete interna)", async () => {
    const lookup = makeSafeLookup(resolver([{ address: "8.8.8.8", family: 4 }, { address: "10.0.0.5", family: 4 }]));
    const err = await new Promise((resolve) => lookup("trappola.example", {}, (e) => resolve(e)));
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/privato/);
  });

  it("accetta indirizzi pubblici (anche con all: true)", async () => {
    const lookup = makeSafeLookup(resolver([{ address: "8.8.8.8", family: 4 }]));
    const one = await new Promise((resolve) => lookup("ok.example", {}, (e, a) => resolve([e, a])));
    expect(one).toEqual([null, "8.8.8.8"]);
    const all = await new Promise((resolve) => lookup("ok.example", { all: true }, (e, a) => resolve([e, a])));
    expect(all).toEqual([null, [{ address: "8.8.8.8", family: 4 }]]);
  });

  it("con le richieste vere, un server sulla rete locale non viene mai contattato", async () => {
    let hits = 0;
    const server = http.createServer((_req, res) => {
      hits++;
      res.end("segreto");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const { port } = server.address() as AddressInfo;
    try {
      // localhost con porta: rifiutato prima di partire.
      expect((await checkUrl(`http://127.0.0.1:${port}/`)).status).toBe("refused");
      // Anche saltando i controlli sul link, la connessione stessa rifiuta un
      // nome che si risolve in un indirizzo locale (protezione dentro lookup).
      await expect(
        nodeRequester(new URL(`http://localhost:${port}/`), "GET", AbortSignal.timeout(3000)),
      ).rejects.toThrow(/privato/);
      expect(hits).toBe(0);
    } finally {
      server.close();
    }
  });
});

describe("checkUrl", () => {
  it("2xx: funziona", async () => {
    const { request } = fake({ "https://istat.it/a": ok });
    expect(await checkUrl("https://istat.it/a", { request })).toMatchObject({ status: "ok", code: 200, detail: "" });
  });

  it("404 e 410: rotto", async () => {
    const { request } = fake({ "https://istat.it/a": { status: 404, location: null } });
    expect(await checkUrl("https://istat.it/a", { request })).toMatchObject({ status: "broken", code: 404 });
  });

  it("HEAD non accettato: riprova con GET", async () => {
    const { request, seen } = fake({
      "https://istat.it/a": (m) => (m === "HEAD" ? { status: 405, location: null } : ok),
    });
    expect((await checkUrl("https://istat.it/a", { request })).status).toBe("ok");
    expect(seen).toEqual(["HEAD https://istat.it/a", "GET https://istat.it/a"]);
  });

  it("403 e 429: da aprire a mano (non rotto)", async () => {
    const { request } = fake({ "https://x.example/a": { status: 403, location: null } });
    expect((await checkUrl("https://x.example/a", { request })).status).toBe("uncertain");
  });

  it("5xx e connessione rifiutata: non risponde", async () => {
    const { request } = fake({
      "https://a.example/": { status: 503, location: null },
      "https://b.example/": Object.assign(new Error("refused"), { code: "ECONNREFUSED" }),
      "https://c.example/": Object.assign(new Error("timeout"), { code: "ETIMEDOUT" }),
    });
    expect((await checkUrl("https://a.example/", { request })).status).toBe("unreachable");
    expect((await checkUrl("https://b.example/", { request })).status).toBe("unreachable");
    expect((await checkUrl("https://c.example/", { request })).detail).toMatch(/non risponde entro/);
  });

  it("dominio inesistente: rotto", async () => {
    const { request } = fake({});
    expect(await checkUrl("https://non-esiste.example/", { request })).toMatchObject({
      status: "broken",
      detail: expect.stringMatching(/dominio non si trova/),
    });
  });

  it("segue i redirect e ricorda dove porta", async () => {
    const { request } = fake({
      "http://istat.it/a": { status: 301, location: "https://www.istat.it/a" },
      "https://www.istat.it/a": ok,
    });
    expect(await checkUrl("http://istat.it/a", { request })).toMatchObject({
      status: "ok",
      final_url: "https://www.istat.it/a",
    });
  });

  it("un redirect verso la rete interna viene rifiutato prima di partire", async () => {
    const { request, seen } = fake({
      "https://furbo.example/": { status: 302, location: "http://169.254.169.254/latest/meta-data/" },
    });
    expect((await checkUrl("https://furbo.example/", { request })).status).toBe("refused");
    expect(seen).toEqual(["HEAD https://furbo.example/"]);
  });

  it("troppi redirect: da aprire a mano", async () => {
    const { request, seen } = fake({
      "https://giro.example/": { status: 302, location: "https://giro.example/" },
    });
    expect((await checkUrl("https://giro.example/", { request })).status).toBe("uncertain");
    expect(seen).toHaveLength(LIMITI.maxRedirect + 1);
  });
});

describe("checkLinks", () => {
  it("massimo LIMITI.maxLink link per articolo, senza doppioni", () => {
    const content = Array.from({ length: 40 }, (_, i) => `https://s${i}.example/x https://s${i}.example/x`).join(" ");
    const { urls, skipped } = linksToCheck({ excerpt: "", content });
    expect(urls).toHaveLength(LIMITI.maxLink);
    expect(skipped).toBe(40 - LIMITI.maxLink);
  });

  it("mantiene l'ordine dei link", async () => {
    const { request } = fake({ "https://a.example/": ok, "https://b.example/": { status: 404, location: null } });
    const r = await checkLinks(["https://a.example/", "https://b.example/"], request);
    expect(r.map((x) => x.status)).toEqual(["ok", "broken"]);
  });
});
