import { Suspense } from "react";
import { AuthLayout } from "@/components/auth-layout";
import { Logo } from "@/components/logo";
import { MfaForm } from "@/components/mfa-form";
import { safeNext } from "@/lib/session-policy";

// Secondo passaggio dell'accesso: registrazione del telefono (prima volta)
// o codice a 6 cifre. Il proxy manda qui chi ha solo la password.
export default function VerificaPage({ searchParams }: PageProps<"/accesso/verifica">) {
  return (
    <AuthLayout>
      <Suspense fallback={<div className="h-80" aria-busy="true" />}>
        <Verifica searchParams={searchParams} />
      </Suspense>
    </AuthLayout>
  );
}

async function Verifica({ searchParams }: { searchParams: PageProps<"/accesso/verifica">["searchParams"] }) {
  const params = await searchParams;
  const next = safeNext(params.next);

  return (
    <div className="rounded-2xl border bg-card/95 p-6 shadow-xl shadow-black/5 backdrop-blur sm:p-8">
      <Logo />
      <h1 className="mt-6 text-xl font-semibold tracking-tight">Verifica in due passaggi</h1>
      <p className="mt-1.5 mb-6 text-sm text-muted-foreground">
        Per entrare serve anche il codice dell&apos;app sul tuo telefono.
      </p>
      <MfaForm next={next} />
    </div>
  );
}
