import "server-only";

import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import type { LookupFunction } from "node:net";
import { textLinks } from "./domains";

// ============================================================================
// CONTROLLO DEI LINK DELLE FONTI
// Apre (solo le intestazioni) ogni link citato nell'articolo e dice se esiste
// e risponde. Regole di sicurezza, perché il server apre indirizzi scritti da
// un utente (rischio SSRF):
//   - solo http/https, porte standard, niente nome utente o password nel link;
//   - il nome del sito si risolve e si rifiuta ogni indirizzo privato o
//     riservato (rete interna, localhost, metadati del cloud...). Il controllo
//     è DENTRO la connessione (opzione lookup), così un DNS che cambia
//     risposta tra controllo e connessione non serve a niente;
//   - i redirect si seguono a mano (massimo 4), ognuno ricontrollato;
//   - si leggono solo le intestazioni (HEAD, o GET chiuso subito);
//   - tempo massimo per link e per tutto il controllo, pochi link alla volta,
//     al massimo LIMITI.maxLink link per articolo.
// ============================================================================

export const LIMITI = {
  maxLink: 30,
  insieme: 5, // link controllati in parallelo
  timeoutLinkMs: 6_000,
  timeoutTotaleMs: 20_000,
  maxRedirect: 4,
  // Si può ricontrollare lo stesso articolo al massimo una volta ogni...
  attesaMinimaMs: 60_000,
} as const;

export type LinkStatus = "ok" | "broken" | "unreachable" | "uncertain" | "refused";

export type LinkResult = {
  url: string;
  host: string;
  status: LinkStatus;
  code: number | null;
  detail: string;
  final_url?: string;
};

export const LINK_STATUS_LABELS: Record<LinkStatus, string> = {
  ok: "Funziona",
  broken: "Rotto",
  unreachable: "Non risponde",
  uncertain: "Da aprire a mano",
  refused: "Non controllato",
};

// ---------------------------------------------------------------------------
// Indirizzi pubblici
// ---------------------------------------------------------------------------

function ipv4Parts(ip: string) {
  const p = ip.split(".").map(Number);
  return p.length === 4 && p.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? p : null;
}

function publicV4(ip: string) {
  const p = ipv4Parts(ip);
  if (!p) return false;
  const [a, b, c] = p;
  if (a === 0 || a === 10 || a === 127) return false; // "questa rete", privati, loopback
  if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT
  if (a === 169 && b === 254) return false; // link-local (metadati del cloud)
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false; // IETF, documentazione
  if (a === 192 && b === 88 && c === 99) return false; // 6to4 relay
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmark
  if (a === 198 && b === 51 && c === 100) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  if (a >= 224) return false; // multicast, riservati, broadcast
  return true;
}

// IPv6 in 8 gruppi da 16 bit (null se non valido).
function ipv6Groups(ip: string): number[] | null {
  let s = ip.toLowerCase().replace(/%.*$/, "");
  const v4 = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const p = ipv4Parts(v4[1]);
    if (!p) return null;
    s = s.slice(0, -v4[1].length) + `${((p[0] << 8) | p[1]).toString(16)}:${((p[2] << 8) | p[3]).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const all = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (all.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return all.map((g) => parseInt(g, 16));
}

function publicV6(ip: string) {
  const g = ipv6Groups(ip);
  if (!g) return false;
  // IPv4 dentro IPv6 (::ffff:a.b.c.d): vale la regola IPv4.
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) {
    return publicV4(`${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`);
  }
  // Solo indirizzi globali 2000::/3, tranne documentazione, Teredo, 6to4, ORCHID.
  if (g[0] < 0x2000 || g[0] > 0x3fff) return false;
  if (g[0] === 0x2001 && (g[1] === 0x0db8 || g[1] < 0x0200)) return false;
  if (g[0] === 0x2002) return false;
  return true;
}

export function isPublicAddress(ip: string) {
  const v = net.isIP(ip);
  return v === 4 ? publicV4(ip) : v === 6 ? publicV6(ip) : false;
}

export class RefusedError extends Error {
  code = "EREFUSED_PRIVATE";
}

type Resolver = (
  host: string,
  options: { all: true },
  cb: (err: NodeJS.ErrnoException | null, addrs: dns.LookupAddress[]) => void,
) => void;

// Funzione "lookup" per http/https: risolve il nome e rifiuta la connessione
// se anche uno solo degli indirizzi non è pubblico.
export function makeSafeLookup(resolve: Resolver = dns.lookup as unknown as Resolver): LookupFunction {
  return ((hostname: string, options: dns.LookupOptions, callback: (...args: unknown[]) => void) => {
    resolve(hostname, { all: true }, (err, addrs) => {
      if (err) return callback(err);
      const list = (addrs ?? []).filter((a) => !options?.family || a.family === options.family);
      if (!list.length) return callback(Object.assign(new Error("Nessun indirizzo"), { code: "ENOTFOUND" }));
      if (list.some((a) => !isPublicAddress(a.address))) {
        return callback(new RefusedError("Indirizzo privato o riservato"));
      }
      if (options?.all) return callback(null, list);
      callback(null, list[0].address, list[0].family);
    });
  }) as LookupFunction;
}

// Il link si può aprire? Controlla protocollo, credenziali, porta e, se il
// sito è scritto come indirizzo IP, che sia pubblico.
export function targetProblem(u: URL): string | null {
  if (u.protocol !== "http:" && u.protocol !== "https:") return "Solo link http o https.";
  if (u.username || u.password) return "Il link contiene nome utente o password.";
  if (u.port && !((u.protocol === "http:" && u.port === "80") || (u.protocol === "https:" && u.port === "443"))) {
    return "Il link usa una porta non standard: aprilo a mano.";
  }
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) && !isPublicAddress(host)) return "Il link punta a un indirizzo interno: non si controlla.";
  if (!host.includes(".") || host.endsWith(".local") || host.endsWith(".internal") || host === "localhost") {
    return "Il link punta a un indirizzo interno: non si controlla.";
  }
  return null;
}

// ---------------------------------------------------------------------------
// Richieste
// ---------------------------------------------------------------------------

export type HeadResponse = { status: number; location: string | null };
export type Requester = (url: URL, method: "HEAD" | "GET", signal: AbortSignal) => Promise<HeadResponse>;

const safeLookup = makeSafeLookup();
const USER_AGENT = "Mozilla/5.0 (compatible; ImmoderatiLinkCheck/1.0; controllo delle fonti)";

export const nodeRequester: Requester = (url, method, signal) =>
  new Promise((resolve, reject) => {
    const mod = url.protocol === "https:" ? https : http;
    const req = mod.request(
      url,
      {
        method,
        lookup: safeLookup,
        signal,
        timeout: LIMITI.timeoutLinkMs,
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/xhtml+xml,application/pdf,*/*;q=0.8",
          "accept-language": "it,en;q=0.8",
        },
      },
      (res) => {
        const location = typeof res.headers.location === "string" ? res.headers.location : null;
        resolve({ status: res.statusCode ?? 0, location });
        res.destroy(); // il corpo della pagina non serve
      },
    );
    req.on("timeout", () => req.destroy(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" })));
    req.on("error", reject);
    req.end();
  });

function fromError(e: unknown, timeoutMs: number): Pick<LinkResult, "status" | "detail"> {
  const err = e as NodeJS.ErrnoException;
  const code = err?.code ?? err?.name ?? "";
  if (e instanceof RefusedError || code === "EREFUSED_PRIVATE") {
    return { status: "refused", detail: "Il link punta a un indirizzo interno: non si controlla." };
  }
  if (code === "ENOTFOUND" || code === "EAI_NONAME") {
    return { status: "broken", detail: "Il sito non esiste (il dominio non si trova)." };
  }
  if (code === "ETIMEDOUT" || code === "AbortError" || code === "ABORT_ERR" || code === "TimeoutError") {
    return { status: "unreachable", detail: `Il sito non risponde entro ${Math.round(timeoutMs / 1000)} secondi.` };
  }
  if (/CERT|SSL|TLS|SELF_SIGNED/i.test(code)) {
    return { status: "uncertain", detail: "Il certificato di sicurezza del sito non è valido: aprilo a mano." };
  }
  return { status: "unreachable", detail: "Il sito non risponde (connessione rifiutata o interrotta)." };
}

function fromStatus(status: number): Pick<LinkResult, "status" | "detail"> {
  if (status >= 200 && status < 300) return { status: "ok", detail: "" };
  if (status === 404 || status === 410) {
    return { status: "broken", detail: `La pagina non esiste più (codice ${status}).` };
  }
  if (status === 401 || status === 403 || status === 429 || status === 451) {
    return {
      status: "uncertain",
      detail: `Il sito non lascia controllare il link in automatico (codice ${status}): aprilo a mano.`,
    };
  }
  if (status >= 500) return { status: "unreachable", detail: `Il sito ha un problema (codice ${status}).` };
  if (status >= 400) return { status: "broken", detail: `Il sito risponde con un errore (codice ${status}).` };
  return { status: "uncertain", detail: `Risposta insolita (codice ${status}): aprilo a mano.` };
}

// Controlla un link, seguendo i redirect. Non lancia mai errori.
export async function checkUrl(
  raw: string,
  { request = nodeRequester, signal }: { request?: Requester; signal?: AbortSignal } = {},
): Promise<LinkResult> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { url: raw, host: "", status: "broken", code: null, detail: "Il link non è scritto bene." };
  }
  const base = { url: raw, host: url.hostname.replace(/^www\./, "") };
  for (let hop = 0; hop <= LIMITI.maxRedirect; hop++) {
    const problem = targetProblem(url);
    if (problem) return { ...base, status: "refused", code: null, detail: problem };
    const one = AbortSignal.timeout(LIMITI.timeoutLinkMs);
    const s = signal ? AbortSignal.any([signal, one]) : one;
    let res: HeadResponse;
    try {
      res = await request(url, "HEAD", s);
      // Molti siti rispondono male a HEAD: si riprova con GET.
      if (res.status >= 400) res = await request(url, "GET", s);
    } catch (e) {
      return { ...base, code: null, ...fromError(e, LIMITI.timeoutLinkMs) };
    }
    if (res.status >= 300 && res.status < 400 && res.location) {
      try {
        url = new URL(res.location, url);
      } catch {
        return { ...base, status: "uncertain", code: res.status, detail: "Il sito rimanda a un indirizzo non valido." };
      }
      continue;
    }
    const final = url.href !== new URL(raw).href ? { final_url: url.href } : {};
    return { ...base, code: res.status, ...fromStatus(res.status), ...final };
  }
  return { ...base, status: "uncertain", code: null, detail: "Troppi rimandi da una pagina all'altra: aprilo a mano." };
}

// I link da controllare in un articolo: senza doppioni, al massimo maxLink.
export function linksToCheck(post: { excerpt: string; content: string }) {
  const urls = [...new Set(textLinks(`${post.excerpt ?? ""}\n${post.content ?? ""}`).map((l) => l.url))];
  return { urls: urls.slice(0, LIMITI.maxLink), skipped: Math.max(0, urls.length - LIMITI.maxLink) };
}

// Controlla tutti i link, pochi alla volta, entro il tempo massimo.
export async function checkLinks(urls: string[], request: Requester = nodeRequester): Promise<LinkResult[]> {
  const list = urls.slice(0, LIMITI.maxLink);
  const out: LinkResult[] = new Array(list.length);
  const deadline = AbortSignal.timeout(LIMITI.timeoutTotaleMs);
  let next = 0;
  async function worker() {
    while (next < list.length) {
      const i = next++;
      if (deadline.aborted) {
        out[i] = {
          url: list[i],
          host: "",
          status: "unreachable",
          code: null,
          detail: "Controllo interrotto: ci voleva troppo tempo. Riprova più tardi.",
        };
        continue;
      }
      out[i] = await checkUrl(list[i], { request, signal: deadline });
    }
  }
  await Promise.all(Array.from({ length: Math.min(LIMITI.insieme, list.length) }, worker));
  return out;
}
