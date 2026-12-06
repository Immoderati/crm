import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "../login/actions";
import { createContact } from "./actions";

export default function ContattiPage({ searchParams }: PageProps<"/contatti">) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 p-8">
      <Suspense fallback={<p>Caricamento…</p>}>
        <Contatti searchParams={searchParams} />
      </Suspense>
    </main>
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

  const header = (
    <header className="flex items-center justify-between gap-4">
      <h1 className="text-2xl font-semibold">Contatti</h1>
      <form action={signOut} className="flex items-center gap-3 text-sm">
        <span className="text-neutral-500">{user.displayName ?? user.email}</span>
        <button className="rounded-md border px-3 py-1">Esci</button>
      </form>
    </header>
  );

  if (user.role === "pending") {
    return (
      <>
        {header}
        <p className="rounded-md bg-amber-50 p-4 text-amber-900">
          Il tuo account è in attesa di abilitazione da parte di un
          amministratore.
        </p>
      </>
    );
  }

  const supabase = await createClient();
  const { data: contacts, error: loadError } = await supabase
    .from("contacts")
    .select("id, first_name, last_name, email, phone, company")
    .order("last_name")
    .order("first_name")
    .limit(500);

  return (
    <>
      {header}

      <form
        action={createContact}
        className="grid grid-cols-1 gap-3 rounded-lg border p-4 sm:grid-cols-6"
      >
        <h2 className="font-medium sm:col-span-6">Nuovo contatto</h2>
        {error && (
          <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800 sm:col-span-6">
            {error}
          </p>
        )}
        <Field name="first_name" label="Nome" className="sm:col-span-3" />
        <Field name="last_name" label="Cognome" className="sm:col-span-3" />
        <Field name="email" label="Email" type="email" className="sm:col-span-2" />
        <Field name="phone" label="Telefono" type="tel" className="sm:col-span-2" />
        <Field name="company" label="Azienda" className="sm:col-span-2" />
        <div className="sm:col-span-6">
          <button className="rounded-md bg-neutral-900 px-4 py-2 text-white dark:bg-white dark:text-neutral-900">
            Aggiungi
          </button>
        </div>
      </form>

      {loadError ? (
        <p role="alert" className="text-red-700">
          Impossibile caricare i contatti.
        </p>
      ) : contacts.length === 0 ? (
        <p className="text-neutral-500">Nessun contatto ancora.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="border-b text-neutral-500">
            <tr>
              <th className="py-2">Nome</th>
              <th>Email</th>
              <th>Telefono</th>
              <th>Azienda</th>
            </tr>
          </thead>
          <tbody>
            {contacts.map((c) => (
              <tr key={c.id} className="border-b last:border-0">
                <td className="py-2">
                  {[c.first_name, c.last_name].filter(Boolean).join(" ") || "—"}
                </td>
                <td>{c.email ?? "—"}</td>
                <td>{c.phone ?? "—"}</td>
                <td>{c.company ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function Field({
  name,
  label,
  type = "text",
  className = "",
}: {
  name: string;
  label: string;
  type?: string;
  className?: string;
}) {
  return (
    <label className={`flex flex-col gap-1 text-sm ${className}`}>
      {label}
      <input name={name} type={type} className="rounded-md border px-3 py-2" />
    </label>
  );
}
