import { Suspense } from "react";
import {
  AppHeader,
  ErrorBox,
  NoticeBox,
  NotAllowed,
} from "@/components/app-header";
import { getCurrentUser, isAdmin, ROLE_LABELS, type AppRole } from "@/lib/auth";
import { formatDate } from "@/lib/posts";
import { createClient } from "@/lib/supabase/server";
import { setRole } from "./actions";

type UserRow = { id: string; email: string; display_name: string | null; role: AppRole; created_at: string };

const ROLE_ORDER: AppRole[] = ["pending", "autore", "revisore", "staff", "admin"];

export default function UtentiPage({ searchParams }: PageProps<"/utenti">) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-8">
      <Suspense fallback={<p>Caricamento…</p>}>
        <Utenti searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Utenti({ searchParams }: { searchParams: PageProps<"/utenti">["searchParams"] }) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const pick = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : undefined);
  const header = <AppHeader user={user} title="Utenti" />;

  if (!isAdmin(user)) {
    return <>{header}<NotAllowed text="Solo un amministratore vede questa pagina." /></>;
  }

  const supabase = await createClient();
  const { data: users, error } = await supabase.rpc("admin_list_users");

  return (
    <>
      {header}
      <NoticeBox message={pick("message")} />
      <ErrorBox message={pick("error")} />
      {error ? (
        <p role="alert" className="text-red-700">Impossibile caricare gli utenti.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="border-b text-neutral-500">
            <tr>
              <th className="py-2">Nome</th>
              <th>Email</th>
              <th>Registrato il</th>
              <th>Ruolo</th>
            </tr>
          </thead>
          <tbody>
            {((users ?? []) as UserRow[]).map((u) => (
              <tr key={u.id} className="border-b last:border-0">
                <td className="py-2">{u.display_name ?? "—"}</td>
                <td>{u.email}</td>
                <td>{formatDate(u.created_at)}</td>
                <td>
                  {u.id === user.id ? (
                    <span>{ROLE_LABELS[u.role]} (tu)</span>
                  ) : (
                    <form action={setRole} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={u.id} />
                      <select name="role" defaultValue={u.role} className="rounded-md border px-2 py-1">
                        {ROLE_ORDER.map((r) => (
                          <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                        ))}
                      </select>
                      <button className="rounded-md border px-3 py-1">Salva</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
