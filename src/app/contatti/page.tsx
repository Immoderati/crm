import { Suspense } from "react";
import { Building2, Mail, Phone, UserPlus, UsersRound } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AppShell, PendingNotice, ShellFallback } from "@/components/app-shell";
import { Alert, Avatar, Card, CardHeader, EmptyState, Field, Input, buttonClass } from "@/components/ui";
import { createContact } from "./actions";

export default function ContattiPage({ searchParams }: PageProps<"/contatti">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Contatti searchParams={searchParams} />
    </Suspense>
  );
}

async function Contatti({
  searchParams,
}: {
  searchParams: PageProps<"/contatti">["searchParams"];
}) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const error = typeof params.error === "string" ? params.error : undefined;
  const shell = { user, active: "contatti" as const, title: "Contatti" };

  if (user.role === "pending") {
    return <AppShell {...shell}><PendingNotice /></AppShell>;
  }

  const supabase = await createClient();
  const { data: contacts, error: loadError } = await supabase
    .from("contacts")
    .select("id, first_name, last_name, email, phone, company")
    .order("last_name")
    .order("first_name")
    .limit(500);

  return (
    <AppShell
      {...shell}
      description={
        contacts?.length
          ? `Rubrica condivisa della redazione · ${contacts.length} ${contacts.length === 1 ? "contatto" : "contatti"}.`
          : "Rubrica condivisa della redazione."
      }
    >
      <Card>
        <CardHeader
          icon={<UserPlus />}
          title="Nuovo contatto"
          description="Basta almeno un nome oppure un'email. Il resto è facoltativo."
        />
        <form action={createContact} className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-6">
          {error && <Alert tone="error" className="sm:col-span-6">{error}</Alert>}
          <Field label="Nome" className="sm:col-span-3">
            <Input name="first_name" autoComplete="off" />
          </Field>
          <Field label="Cognome" className="sm:col-span-3">
            <Input name="last_name" autoComplete="off" />
          </Field>
          <Field label="Email" className="sm:col-span-2">
            <Input name="email" type="email" autoComplete="off" />
          </Field>
          <Field label="Telefono" className="sm:col-span-2">
            <Input name="phone" type="tel" autoComplete="off" />
          </Field>
          <Field label="Azienda" className="sm:col-span-2">
            <Input name="company" autoComplete="off" />
          </Field>
          <div className="sm:col-span-6">
            <button className={buttonClass("primary")}>
              <UserPlus aria-hidden />
              Aggiungi
            </button>
          </div>
        </form>
      </Card>

      {loadError ? (
        <Alert tone="error">Impossibile caricare i contatti.</Alert>
      ) : contacts.length === 0 ? (
        <EmptyState
          icon={<UsersRound />}
          title="Nessun contatto ancora."
          description="Aggiungi il primo con il modulo qui sopra."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_150px_minmax(0,1fr)] gap-4 border-b bg-muted/50 px-5 py-2.5 text-xs font-medium text-muted-foreground md:grid">
            <span>Nome</span>
            <span>Email</span>
            <span>Telefono</span>
            <span>Azienda</span>
          </div>
          <ul className="divide-y">
            {contacts.map((c) => {
              const name = [c.first_name, c.last_name].filter(Boolean).join(" ");
              return (
                <li
                  key={c.id}
                  className="grid gap-1.5 px-5 py-3.5 text-sm md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_150px_minmax(0,1fr)] md:items-center md:gap-4"
                >
                  <span className="flex min-w-0 items-center gap-3 font-medium">
                    <Avatar name={name || c.email} />
                    <span className="truncate">{name || "—"}</span>
                  </span>
                  <Cell icon={<Mail />} label="Email">
                    {c.email ? (
                      <a href={`mailto:${c.email}`} className="truncate hover:text-foreground hover:underline">
                        {c.email}
                      </a>
                    ) : "—"}
                  </Cell>
                  <Cell icon={<Phone />} label="Telefono">
                    {c.phone ? (
                      <a href={`tel:${c.phone}`} className="hover:text-foreground hover:underline">
                        {c.phone}
                      </a>
                    ) : "—"}
                  </Cell>
                  <Cell icon={<Building2 />} label="Azienda">{c.company ?? "—"}</Cell>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </AppShell>
  );
}

// Su telefono ogni dato ha la sua icona; su schermo largo è una colonna.
function Cell({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-2 pl-11 text-muted-foreground md:pl-0">
      <span className="md:hidden [&_svg]:size-3.5" aria-hidden>{icon}</span>
      <span className="sr-only md:hidden">{label}: </span>
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}
