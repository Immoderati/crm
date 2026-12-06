import { Suspense } from "react";
import { Save } from "lucide-react";
import {
  AppShell,
  ErrorBox,
  NoticeBox,
  NotAllowed,
  ShellFallback,
} from "@/components/app-shell";
import { Alert, Avatar, Card, Pill, Select, buttonClass } from "@/components/ui";
import { getCurrentUser, isAdmin, ROLE_LABELS, type AppRole } from "@/lib/auth";
import { formatDate } from "@/lib/posts";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { setRole } from "./actions";

type UserRow = { id: string; email: string; display_name: string | null; role: AppRole; created_at: string };

const ROLE_ORDER: AppRole[] = ["pending", "autore", "revisore", "staff", "admin"];

const ROLE_STYLES: Record<AppRole, string> = {
  pending: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200",
  staff: "",
  autore: "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-200",
  revisore: "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800/70 dark:bg-violet-950/50 dark:text-violet-200",
  admin: "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200",
};

export default function UtentiPage({ searchParams }: PageProps<"/utenti">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Utenti searchParams={searchParams} />
    </Suspense>
  );
}

async function Utenti({ searchParams }: { searchParams: PageProps<"/utenti">["searchParams"] }) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const pick = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : undefined);
  const shell = { user, active: "utenti" as const, title: "Utenti" };

  if (!isAdmin(user)) {
    return <AppShell {...shell}><NotAllowed text="Solo un amministratore vede questa pagina." /></AppShell>;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_list_users");
  const users = (data ?? []) as UserRow[];
  const waiting = users.filter((u) => u.role === "pending").length;

  return (
    <AppShell
      {...shell}
      description={
        waiting
          ? `${waiting === 1 ? "1 persona aspetta" : `${waiting} persone aspettano`} di essere abilitata. Scegli il ruolo e clicca "Salva".`
          : "Scegli il ruolo di ogni persona e clicca \"Salva\" sulla stessa riga."
      }
    >
      <NoticeBox message={pick("message")} />
      <ErrorBox message={pick("error")} />
      {error ? (
        <Alert tone="error">Impossibile caricare gli utenti.</Alert>
      ) : (
        <Card className="overflow-hidden">
          <div className="hidden grid-cols-[minmax(0,1fr)_150px_280px] gap-4 border-b bg-muted/50 px-5 py-2.5 text-xs font-medium text-muted-foreground md:grid">
            <span>Persona</span>
            <span>Registrato il</span>
            <span>Ruolo</span>
          </div>
          <ul className="divide-y">
            {users.map((u) => (
              <li
                key={u.id}
                className={cn(
                  "grid gap-3 px-5 py-4 md:grid-cols-[minmax(0,1fr)_150px_280px] md:items-center md:gap-4",
                  u.role === "pending" && "bg-amber-50/50 dark:bg-amber-950/20",
                )}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={u.display_name ?? u.email} className="size-9" />
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 truncate font-medium">
                      {u.display_name ?? "—"}
                      {u.role === "pending" && <Pill className={ROLE_STYLES.pending}>Nuovo</Pill>}
                    </p>
                    <p className="truncate text-sm text-muted-foreground">{u.email}</p>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">
                  <span className="md:hidden">Registrato il </span>
                  {formatDate(u.created_at)}
                </p>
                <div>
                  {u.id === user.id ? (
                    <Pill className={ROLE_STYLES[u.role]}>{ROLE_LABELS[u.role]} (tu)</Pill>
                  ) : (
                    <form action={setRole} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={u.id} />
                      <Select
                        name="role"
                        defaultValue={u.role}
                        aria-label={`Ruolo di ${u.display_name ?? u.email}`}
                        className="flex-1"
                      >
                        {ROLE_ORDER.map((r) => (
                          <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                        ))}
                      </Select>
                      <button className={buttonClass("secondary", "sm", "h-9")}>
                        <Save aria-hidden />
                        Salva
                      </button>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </AppShell>
  );
}
