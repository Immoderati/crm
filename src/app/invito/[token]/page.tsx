import { Suspense } from "react";
import Link from "next/link";
import { UserPlus } from "lucide-react";
import { AuthLayout } from "@/components/auth-layout";
import { Logo } from "@/components/logo";
import { Alert, Field, Input, buttonClass } from "@/components/ui";
import { ROLE_LABELS, type AppRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { acceptInvite } from "./actions";

type Invite = {
  role: AppRole;
  invitee_name: string | null;
  invitee_email: string | null;
  invited_by_name: string | null;
  expires_at: string;
};

export default function InvitoPage({ params, searchParams }: PageProps<"/invito/[token]">) {
  return (
    <AuthLayout>
      <Suspense fallback={<div className="h-80" aria-busy="true" />}>
        <InviteForm params={params} searchParams={searchParams} />
      </Suspense>
    </AuthLayout>
  );
}

async function InviteForm({
  params,
  searchParams,
}: {
  params: PageProps<"/invito/[token]">["params"];
  searchParams: PageProps<"/invito/[token]">["searchParams"];
}) {
  const { token } = await params;
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : undefined;

  let invite: Invite | null = null;
  if (/^[0-9a-f]{64}$/.test(token)) {
    const supabase = await createClient();
    const { data } = await supabase.rpc("invite_info", { p_token: token });
    invite = (Array.isArray(data) ? data[0] : null) ?? null;
  }

  if (!invite) {
    return (
      <div className="rounded-2xl border bg-card/95 p-6 shadow-xl shadow-black/5 backdrop-blur sm:p-8">
        <Logo />
        <h1 className="mt-6 text-xl font-semibold tracking-tight">Invito non valido</h1>
        <Alert tone="error" className="mt-4">
          Questo link d&apos;invito è scaduto (vale 48 ore), è già stato usato oppure non è
          completo. Chiedi un link nuovo all&apos;amministratore.
        </Alert>
        <Link href="/login" className={buttonClass("secondary", "md", "mt-4 w-full")}>
          Vai ad &quot;Accedi&quot;
        </Link>
      </div>
    );
  }

  const [first, ...rest] = (invite.invitee_name ?? "").split(" ");
  const expires = new Intl.DateTimeFormat("it-IT", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/Rome",
  }).format(new Date(invite.expires_at));

  return (
    <div className="rounded-2xl border bg-card/95 p-6 shadow-xl shadow-black/5 backdrop-blur sm:p-8">
      <Logo />
      <h1 className="mt-6 text-xl font-semibold tracking-tight">Sei stato invitato</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        {invite.invited_by_name ? `${invite.invited_by_name} ti ha invitato` : "Sei stato invitato"} come{" "}
        <strong className="text-foreground">{ROLE_LABELS[invite.role]}</strong>. Crea il tuo account: il
        link vale fino al {expires}.
      </p>

      <form action={acceptInvite} className="mt-6 flex flex-col gap-4">
        {error && <Alert tone="error">{error}</Alert>}
        <input type="hidden" name="token" value={token} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Nome">
            <Input name="first_name" autoComplete="given-name" defaultValue={first || ""} />
          </Field>
          <Field label="Cognome">
            <Input name="last_name" autoComplete="family-name" defaultValue={rest.join(" ")} />
          </Field>
        </div>
        <Field label="Email" hint={invite.invitee_email ? "L'invito vale solo per questa email." : undefined}>
          <Input
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="nome@esempio.it"
            defaultValue={invite.invitee_email ?? ""}
            readOnly={Boolean(invite.invitee_email)}
          />
        </Field>
        <Field label="Password" hint="Almeno 8 caratteri. Scrivila da qualche parte: ti servirà per entrare.">
          <Input name="password" type="password" required minLength={8} autoComplete="new-password" />
        </Field>
        <button className={buttonClass("primary", "md", "mt-1 w-full")}>
          <UserPlus aria-hidden />
          Crea account
        </button>
      </form>
    </div>
  );
}
