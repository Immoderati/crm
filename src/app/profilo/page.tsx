import { Suspense } from "react";
import { KeyRound, LogOut, Mail, Save, ShieldCheck, UserRound } from "lucide-react";
import {
  AppShell,
  ErrorBox,
  NoticeBox,
  ShellFallback,
} from "@/components/app-shell";
import { Avatar, Card, CardHeader, Field, Input, Pill, buttonClass } from "@/components/ui";
import { ROLE_LABELS, getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { signOutEverywhere, updateEmail, updateName, updatePassword } from "./actions";

export default function ProfiloPage({ searchParams }: PageProps<"/profilo">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Profilo searchParams={searchParams} />
    </Suspense>
  );
}

async function Profilo({ searchParams }: { searchParams: PageProps<"/profilo">["searchParams"] }) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const pick = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : undefined);

  const supabase = await createClient();
  // "*": funziona anche prima che la colonna nome/cognome esista.
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  const first = (profile?.first_name as string | null | undefined) ?? "";
  const last = (profile?.last_name as string | null | undefined) ?? "";
  // Profili vecchi: nome e cognome non ancora separati, proponi il nome mostrato.
  const firstDefault = first || last ? first : (user.displayName ?? "");
  const name = user.displayName ?? user.email;

  return (
    <AppShell
      user={user}
      active="profilo"
      title="Il mio profilo"
      description="Cambia il tuo nome, la tua email e la tua password."
    >
      <NoticeBox message={pick("message")} />
      <ErrorBox message={pick("error")} />

      <Card className="flex items-center gap-4 p-5">
        <Avatar name={name} className="size-14 text-base" />
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold">{name}</p>
          <p className="truncate text-sm text-muted-foreground">{user.email}</p>
        </div>
        <Pill className="ml-auto">{ROLE_LABELS[user.role]}</Pill>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <CardHeader
            icon={<UserRound />}
            title="Nome e cognome"
            description="È il nome che gli altri vedono accanto ai tuoi articoli e alle tue revisioni."
          />
          <form action={updateName} className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Nome">
              <Input name="first_name" defaultValue={firstDefault} autoComplete="given-name" />
            </Field>
            <Field label="Cognome">
              <Input name="last_name" defaultValue={last} autoComplete="family-name" />
            </Field>
            <div className="sm:col-span-2">
              <button className={buttonClass("primary")}>
                <Save aria-hidden />
                Salva nome
              </button>
            </div>
          </form>
        </Card>

        <Card>
          <CardHeader
            icon={<Mail />}
            title="Email"
            description="Ti scriviamo per confermare. Finché non confermi, resta valida la vecchia email."
          />
          <form action={updateEmail} className="flex flex-col gap-4 p-5">
            <Field label="Email attuale">
              <Input value={user.email ?? ""} readOnly disabled />
            </Field>
            <Field label="Nuova email">
              <Input name="email" type="email" required autoComplete="email" />
            </Field>
            <Field label="Password attuale" hint="Serve per confermare che sei tu.">
              <Input name="current_password" type="password" required autoComplete="current-password" />
            </Field>
            <div>
              <button className={buttonClass("primary")}>
                <Mail aria-hidden />
                Cambia email
              </button>
            </div>
          </form>
        </Card>

        <Card>
          <CardHeader
            icon={<KeyRound />}
            title="Password"
            description="Almeno 8 caratteri. Usala dal prossimo accesso."
          />
          <form action={updatePassword} className="flex flex-col gap-4 p-5">
            <Field label="Password attuale">
              <Input name="current_password" type="password" required autoComplete="current-password" />
            </Field>
            <Field label="Nuova password">
              <Input name="password" type="password" required minLength={8} autoComplete="new-password" />
            </Field>
            <Field label="Ripeti la nuova password">
              <Input name="password_confirm" type="password" required minLength={8} autoComplete="new-password" />
            </Field>
            <div>
              <button className={buttonClass("primary")}>
                <KeyRound aria-hidden />
                Cambia password
              </button>
            </div>
          </form>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader
            icon={<ShieldCheck />}
            title="Accesso e dispositivi"
            description="Per entrare servono la password e il codice dell'app sul telefono. Hai perso il telefono? Chiedi a un amministratore di azzerare la verifica. Hai lasciato il CRM aperto su un altro computer? Esci da tutti i dispositivi."
          />
          <form action={signOutEverywhere} className="border-t p-5">
            <button className={buttonClass("secondary")}>
              <LogOut aria-hidden />
              Esci da tutti i dispositivi
            </button>
          </form>
        </Card>
      </div>
    </AppShell>
  );
}
