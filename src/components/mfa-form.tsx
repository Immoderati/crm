"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Loader2, LogOut, ShieldCheck } from "lucide-react";
import { Alert, Field, Input, buttonClass } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";

type Phase =
  | { kind: "loading" }
  | { kind: "enroll"; factorId: string; uri: string; qr: string; secret: string }
  | { kind: "verify"; factorIds: string[] }
  | { kind: "blocked"; message: string };

const AUTHENTICATOR_ANDROID =
  "https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2";
const AUTHENTICATOR_IOS = "https://apps.apple.com/app/google-authenticator/id388497605";

// Messaggi di Supabase Auth (MFA) in italiano semplice.
function mfaMessage(error: { code?: string; message?: string } | null) {
  switch (error?.code) {
    case "mfa_verification_failed":
    case "mfa_challenge_expired":
      return "Codice sbagliato o scaduto. Scrivi le 6 cifre che vedi adesso nell'app; se sbaglia ancora, controlla che l'ora del telefono sia automatica.";
    case "over_request_rate_limit":
    case "too_many_requests":
      return "Troppi tentativi. Aspetta qualche minuto e riprova.";
    case "mfa_totp_enroll_not_enabled":
    case "mfa_totp_verify_not_enabled":
      return "La verifica in due passaggi non è attiva sul server. Avvisa un amministratore.";
    default:
      return "Qualcosa non ha funzionato. Ricarica la pagina e riprova; se succede ancora, avvisa un amministratore.";
  }
}

export function MfaForm({ next }: { next: string }) {
  const supabase = useMemo(() => createClient(), []);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    // Una sola volta, anche se React monta il componente due volte.
    if (started.current) return;
    started.current = true;

    (async () => {
      const { data: level } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (level?.currentLevel === "aal2") {
        window.location.replace(next);
        return;
      }

      const { data, error: listError } = await supabase.auth.mfa.listFactors();
      if (listError || !data) {
        setPhase({ kind: "blocked", message: "Sessione scaduta. Esci e accedi di nuovo." });
        return;
      }
      const verified = data.totp.filter((f) => f.status === "verified");
      if (verified.length) {
        setPhase({ kind: "verify", factorIds: verified.map((f) => f.id) });
        return;
      }

      // Registrazioni lasciate a metà (pagina chiusa prima del codice): si tolgono.
      for (const f of data.all) {
        if (f.factor_type === "totp" && f.status === "unverified") {
          await supabase.auth.mfa.unenroll({ factorId: f.id });
        }
      }

      const stamp = new Intl.DateTimeFormat("it-IT", { dateStyle: "short", timeStyle: "medium" }).format(new Date());
      const { data: enrolled, error: enrollError } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `Telefono ${stamp}`,
        issuer: "Immoderati",
      });
      if (enrollError || !enrolled) {
        setPhase({ kind: "blocked", message: mfaMessage(enrollError) });
        return;
      }
      setPhase({
        kind: "enroll",
        factorId: enrolled.id,
        uri: enrolled.totp.uri,
        qr: enrolled.totp.qr_code,
        secret: enrolled.totp.secret,
      });
    })();
  }, [supabase, next]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (phase.kind !== "enroll" && phase.kind !== "verify") return;
    const clean = code.replace(/\D/g, "");
    if (clean.length !== 6) {
      setError("Il codice ha 6 cifre.");
      return;
    }
    setBusy(true);
    setError(null);
    const ids = phase.kind === "enroll" ? [phase.factorId] : phase.factorIds;
    let lastError: { code?: string } | null = null;
    // Con più telefoni registrati si prova il codice su ognuno.
    for (const factorId of ids) {
      const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: clean });
      if (!verifyError) {
        window.location.assign(next);
        return;
      }
      lastError = verifyError;
    }
    setBusy(false);
    setCode("");
    setError(mfaMessage(lastError));
  }

  return (
    <div className="flex flex-col gap-4">
      {phase.kind === "loading" && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-busy="true">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Un momento…
        </p>
      )}

      {phase.kind === "blocked" && <Alert tone="error">{phase.message}</Alert>}

      {phase.kind === "enroll" && (
        <ol className="flex list-decimal flex-col gap-3 pl-5 text-sm">
          <li>
            Serve un&apos;app per i codici. Su iPhone c&apos;è già (l&apos;app &quot;Password&quot;). Su Android
            installa Google Authenticator, è gratis:{" "}
            <a href={AUTHENTICATOR_ANDROID} target="_blank" rel="noopener noreferrer" className="font-medium underline">
              Google Authenticator per Android
            </a>{" "}
            (o{" "}
            <a href={AUTHENTICATOR_IOS} target="_blank" rel="noopener noreferrer" className="underline">
              per iPhone
            </a>
            , se la preferisci).
          </li>
          <li>
            Tocca il pulsante: si apre l&apos;app e Immoderati viene aggiunto da solo.
            <a href={phase.uri} className={buttonClass("secondary", "md", "mt-2 w-full")}>
              <ExternalLink aria-hidden />
              Aggiungi all&apos;app dei codici
            </a>
            <details className="mt-2 text-muted-foreground">
              <summary className="cursor-pointer">Sei al computer? Inquadra il codice QR con il telefono</summary>
              <span className="mt-2 block w-fit rounded-lg border bg-white p-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- QR in SVG generato da Supabase */}
                <img src={phase.qr} alt="Codice QR da inquadrare con l'app" width={176} height={176} />
              </span>
              <span className="mt-2 block">
                Oppure scrivi nell&apos;app questa chiave:{" "}
                <code className="break-all rounded bg-muted px-1 py-0.5 font-mono text-xs">{phase.secret}</code>
              </span>
            </details>
          </li>
          <li>Torna qui e scrivi le 6 cifre che l&apos;app mostra per Immoderati.</li>
        </ol>
      )}

      {phase.kind === "verify" && (
        <p className="text-sm text-muted-foreground">
          Apri l&apos;app dei codici sul telefono e scrivi le 6 cifre di Immoderati.
        </p>
      )}

      {(phase.kind === "enroll" || phase.kind === "verify") && (
        <form onSubmit={submit} className="flex flex-col gap-4">
          {error && <Alert tone="error">{error}</Alert>}
          <Field label="Codice a 6 cifre">
            <Input
              name="code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]*"
              maxLength={7}
              required
              autoFocus
              placeholder="123456"
            />
          </Field>
          <button disabled={busy} className={buttonClass("primary", "md", "w-full")}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <ShieldCheck aria-hidden />}
            {phase.kind === "enroll" ? "Attiva e entra" : "Verifica"}
          </button>
        </form>
      )}

      <a href="/esci" className={buttonClass("ghost", "sm", "self-center")}>
        <LogOut aria-hidden />
        Esci
      </a>
    </div>
  );
}
