"use client";

import { useActionState, useState } from "react";
import { Check, Copy, Link2, Loader2 } from "lucide-react";
import { Alert, Field, Input, Select, buttonClass } from "@/components/ui";
import type { InviteState } from "@/app/utenti/actions";

const ROLES = [
  { value: "autore", label: "Autore" },
  { value: "revisore", label: "Revisore" },
  { value: "staff", label: "Solo contatti" },
  { value: "admin", label: "Amministratore" },
];

export function InviteForm({
  action,
}: {
  action: (prev: InviteState, formData: FormData) => Promise<InviteState>;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [copied, setCopied] = useState(false);

  async function copy() {
    if (!state.link) return;
    try {
      await navigator.clipboard.writeText(state.link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <form action={formAction} className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_180px_auto] md:items-end">
        <Field label="Nome della persona">
          <Input name="name" required maxLength={120} placeholder="Mario Rossi" />
        </Field>
        <Field label="Email (facoltativa)">
          <Input name="email" type="email" placeholder="Se la scrivi, vale solo per lei" />
        </Field>
        <Field label="Ruolo">
          <Select name="role" defaultValue="autore" className="h-10">
            {ROLES.map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </Select>
        </Field>
        <button className={buttonClass("primary", "md")} disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Link2 aria-hidden />}
          Crea link di invito
        </button>
      </form>

      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.link && (
        <Alert tone="success" title={`Link per ${state.name} (${state.role})`}>
          <p>Copialo e mandalo tu alla persona (WhatsApp, email, …). Vale 48 ore e una volta sola. Non lo vedrai più: se lo perdi, elimina l&apos;invito e creane un altro.</p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <Input readOnly value={state.link} onFocus={(e) => e.currentTarget.select()} className="font-mono text-xs" aria-label="Link di invito" />
            <button type="button" onClick={copy} className={buttonClass("secondary", "md")}>
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
              {copied ? "Copiato" : "Copia link"}
            </button>
          </div>
        </Alert>
      )}
    </div>
  );
}
