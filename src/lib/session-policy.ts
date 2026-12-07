// Regole di durata delle sessioni e verifica in due passaggi (2FA).
// Logica pura: la usano il proxy (src/lib/supabase/proxy.ts) e getCurrentUser
// (src/lib/auth.ts). Supabase gratuito non ha scadenze di sessione: le
// facciamo rispettare noi qui.

const DAY = 24 * 60 * 60 * 1000;

/** Dopo quanti giorni dall'accesso con la password bisogna rientrare (tutti). */
export const MAX_SESSION_DAYS = 30;
/** Dopo quanti giorni senza usare il CRM un amministratore deve rientrare. */
export const ADMIN_IDLE_DAYS = 7;

/** Cookie con l'ultima volta che la persona ha usato il CRM (millisecondi). */
export const ACTIVITY_COOKIE = "imm_ultima_attivita";
/** Header interno: il proxy passa alla pagina il valore *precedente* del cookie. */
export const ACTIVITY_HEADER = "x-imm-ultima-attivita";
/** Il cookie si riscrive al massimo una volta ogni 5 minuti. */
export const ACTIVITY_REFRESH_MS = 5 * 60 * 1000;

/** Pagina dove si registra il telefono o si scrive il codice. */
export const MFA_PATH = "/accesso/verifica";
/** Percorso che chiude la sessione (con ?motivo=...). */
export const SIGN_OUT_PATH = "/esci";

type AmrEntry = { method?: string; timestamp?: number } | string;
export type SessionClaims = { aal?: string | null; amr?: AmrEntry[] | null };

/** true se la sessione ha passato la verifica in due passaggi. */
export function hasMfa(claims: SessionClaims) {
  return claims.aal === "aal2";
}

/** Momento (ms) del primo accesso di questa sessione, dal claim "amr" del token. */
export function signedInAt(claims: SessionClaims): number | null {
  const times = (claims.amr ?? [])
    .map((e) => (typeof e === "object" && e && typeof e.timestamp === "number" ? e.timestamp : null))
    .filter((t): t is number => t !== null && t > 0);
  return times.length ? Math.min(...times) * 1000 : null;
}

/** true se la sessione ha superato la durata massima. */
export function sessionTooOld(claims: SessionClaims, now = Date.now()) {
  const at = signedInAt(claims);
  return at !== null && now - at > MAX_SESSION_DAYS * DAY;
}

/** Legge il valore del cookie di attività (ms) o null se manca o non è valido. */
export function parseActivity(value: string | null | undefined): number | null {
  if (!value || !/^\d{10,16}$/.test(value)) return null;
  return Number(value);
}

/** true se un amministratore è rimasto inattivo troppo a lungo. */
export function adminIdleTooLong(lastActivity: number | null, now = Date.now()) {
  return lastActivity !== null && now - lastActivity > ADMIN_IDLE_DAYS * DAY;
}

/** true se il cookie di attività va riscritto. */
export function activityNeedsRefresh(lastActivity: number | null, now = Date.now()) {
  return lastActivity === null || now - lastActivity > ACTIVITY_REFRESH_MS || lastActivity > now;
}

/** Motivi di uscita forzata e messaggio mostrato nella pagina di accesso. */
export const SIGN_OUT_REASONS = {
  scaduta: `Per sicurezza ogni ${MAX_SESSION_DAYS} giorni bisogna rientrare. Accedi di nuovo.`,
  inattivita: `Non usavi il CRM da più di ${ADMIN_IDLE_DAYS} giorni: per sicurezza gli amministratori devono rientrare. Accedi di nuovo.`,
  ovunque: "Sei uscito da tutti i dispositivi. Accedi di nuovo.",
} as const;

export type SignOutReason = keyof typeof SIGN_OUT_REASONS;

export function signOutMessage(reason: string | null): string | null {
  return reason && reason in SIGN_OUT_REASONS ? SIGN_OUT_REASONS[reason as SignOutReason] : null;
}

/** Percorso interno sicuro a cui tornare (niente "//" o "\"), altrimenti /articoli. */
export function safeNext(value: unknown) {
  const next = typeof value === "string" ? value : "";
  return /^\/(?![\/\\])/.test(next) && !next.includes("\\") ? next : "/articoli";
}
