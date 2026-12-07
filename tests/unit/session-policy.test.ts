import { describe, expect, it } from "vitest";
import {
  ADMIN_IDLE_DAYS,
  MAX_SESSION_DAYS,
  activityNeedsRefresh,
  adminIdleTooLong,
  hasMfa,
  parseActivity,
  safeNext,
  sessionTooOld,
  signOutMessage,
  signedInAt,
} from "@/lib/session-policy";

const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 7, 10, 0, 0);
const sec = (ms: number) => Math.floor(ms / 1000);

describe("sessioni e 2FA", () => {
  it("2FA: solo aal2 passa", () => {
    expect(hasMfa({ aal: "aal2" })).toBe(true);
    expect(hasMfa({ aal: "aal1" })).toBe(false);
    expect(hasMfa({})).toBe(false);
  });

  it("l'ora dell'accesso è la più vecchia del claim amr", () => {
    const login = now - 3 * DAY;
    const claims = { amr: [{ method: "totp", timestamp: sec(now - DAY) }, { method: "password", timestamp: sec(login) }] };
    expect(signedInAt(claims)).toBe(sec(login) * 1000);
    expect(signedInAt({ amr: ["password"] })).toBeNull();
    expect(signedInAt({})).toBeNull();
  });

  it(`dopo ${MAX_SESSION_DAYS} giorni si rientra`, () => {
    const at = (days: number) => ({ amr: [{ method: "password", timestamp: sec(now - days * DAY) }] });
    expect(sessionTooOld(at(MAX_SESSION_DAYS - 1), now)).toBe(false);
    expect(sessionTooOld(at(MAX_SESSION_DAYS + 1), now)).toBe(true);
    expect(sessionTooOld({}, now)).toBe(false);
  });

  it(`admin inattivo da più di ${ADMIN_IDLE_DAYS} giorni`, () => {
    expect(adminIdleTooLong(now - (ADMIN_IDLE_DAYS - 1) * DAY, now)).toBe(false);
    expect(adminIdleTooLong(now - (ADMIN_IDLE_DAYS + 1) * DAY, now)).toBe(true);
    expect(adminIdleTooLong(null, now)).toBe(false);
  });

  it("cookie di attività: valori validi e aggiornamento ogni 5 minuti", () => {
    expect(parseActivity(String(now))).toBe(now);
    expect(parseActivity("abc")).toBeNull();
    expect(parseActivity("")).toBeNull();
    expect(activityNeedsRefresh(null, now)).toBe(true);
    expect(activityNeedsRefresh(now - 60_000, now)).toBe(false);
    expect(activityNeedsRefresh(now - 6 * 60_000, now)).toBe(true);
    expect(activityNeedsRefresh(now + DAY, now)).toBe(true);
  });

  it("messaggi di uscita e percorsi di ritorno sicuri", () => {
    expect(signOutMessage("scaduta")).toMatch(/30 giorni/);
    expect(signOutMessage("inattivita")).toMatch(/7 giorni/);
    expect(signOutMessage("altro")).toBeNull();
    expect(safeNext("/articoli/3?x=1")).toBe("/articoli/3?x=1");
    expect(safeNext("//evil.com")).toBe("/articoli");
    expect(safeNext("/\\evil.com")).toBe("/articoli");
    expect(safeNext("https://evil.com")).toBe("/articoli");
    expect(safeNext(undefined)).toBe("/articoli");
  });
});
