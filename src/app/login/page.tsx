import { Suspense } from "react";
import { LogIn, UserPlus } from "lucide-react";
import { AuthLayout } from "@/components/auth-layout";
import { Logo } from "@/components/logo";
import { Alert, Field, Input, buttonClass } from "@/components/ui";
import { signIn, signUp } from "./actions";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthLayout>
      <Suspense fallback={<div className="h-80" aria-busy="true" />}>
        <LoginForm searchParams={searchParams} />
      </Suspense>
    </AuthLayout>
  );
}

async function LoginForm({
  searchParams,
}: {
  searchParams: PageProps<"/login">["searchParams"];
}) {
  const params = await searchParams;
  const pick = (k: string) =>
    typeof params[k] === "string" ? (params[k] as string) : undefined;
  const error = pick("error");
  const message = pick("message");
  const next = pick("next") ?? "/articoli";

  return (
    <div className="rounded-2xl border bg-card/95 p-6 shadow-xl shadow-black/5 backdrop-blur sm:p-8">
      <Logo />
      <h1 className="mt-6 text-xl font-semibold tracking-tight">Accedi al CRM</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Articoli, revisione e contatti della redazione.
      </p>

      <form className="mt-6 flex flex-col gap-4">
        {error && <Alert tone="error">{error}</Alert>}
        {message && <Alert tone="success">{message}</Alert>}
        <input type="hidden" name="next" value={next} />
        <Field label="Email">
          <Input
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="nome@esempio.it"
          />
        </Field>
        <Field label="Password" hint="Almeno 8 caratteri.">
          <Input
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete="current-password"
          />
        </Field>
        <button formAction={signIn} className={buttonClass("primary", "md", "mt-1 w-full")}>
          <LogIn aria-hidden />
          Accedi
        </button>

        <div className="relative my-1 flex items-center gap-3 text-xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          Prima volta qui?
          <span className="h-px flex-1 bg-border" />
        </div>

        <button formAction={signUp} className={buttonClass("secondary", "md", "w-full")}>
          <UserPlus aria-hidden />
          Registrati
        </button>
      </form>
    </div>
  );
}
