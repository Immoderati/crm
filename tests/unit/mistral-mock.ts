// Mistral finto: sostituisce fetch e risponde come l'API vera
// (chat/completions con il JSON dentro choices[0].message.content).
import { vi } from "vitest";

export type FakeCall = { url: string; body: Record<string, unknown> };

export function mockMistral(reply: unknown | ((call: FakeCall) => Response | Promise<Response>)) {
  const calls: FakeCall[] = [];
  const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const call = { url: String(url), body: JSON.parse(String(init?.body ?? "{}")) };
    calls.push(call);
    if (typeof reply === "function") return (reply as (c: FakeCall) => Response | Promise<Response>)(call);
    return Response.json({ choices: [{ message: { content: JSON.stringify(reply) }, finish_reason: "stop" }] });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { calls, fetchMock };
}

export function withKey(key = "chiave-finta") {
  vi.stubEnv("MISTRAL_API_KEY", key);
  vi.stubEnv("MISTRAL_MODEL", "");
}
