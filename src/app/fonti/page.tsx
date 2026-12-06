import { Suspense } from "react";
import { Ban, Flag, Plus, Save, ShieldAlert, Trash2 } from "lucide-react";
import {
  AppShell,
  ErrorBox,
  NoticeBox,
  NotAllowed,
  PendingNotice,
  ShellFallback,
} from "@/components/app-shell";
import { Alert, Card, CardHeader, EmptyState, Field, Input, Pill, Select, buttonClass } from "@/components/ui";
import { canWrite, getCurrentUser, isAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/posts";
import { LEVEL_LABELS, type SourceLevel } from "@/lib/sources/domains";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { addSource, removeSource, updateSource } from "./actions";

type Row = { domain: string; level: SourceLevel; reason: string; updated_at: string };

const LEVEL_CLASS: Record<SourceLevel, string> = {
  blocca: "border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200",
  segnala: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200",
};

export default function FontiPage({ searchParams }: PageProps<"/fonti">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Fonti searchParams={searchParams} />
    </Suspense>
  );
}

async function Fonti({ searchParams }: { searchParams: PageProps<"/fonti">["searchParams"] }) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const pick = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : undefined);
  const shell = { user, active: "fonti" as const, title: "Elenco fonti" };

  if (user.role === "pending") return <AppShell {...shell}><PendingNotice /></AppShell>;
  if (!canWrite(user)) {
    return <AppShell {...shell}><NotAllowed text="Solo chi scrive o revisiona vede questa pagina." /></AppShell>;
  }
  const admin = isAdmin(user);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("source_domains")
    .select("domain, level, reason, updated_at")
    .order("level")
    .order("domain");
  const rows = (data ?? []) as Row[];

  return (
    <AppShell
      {...shell}
      description="Le fonti che la redazione blocca o vuole segnalare, con il motivo. Un articolo che cita una fonte bloccata non può andare in revisione né essere pubblicato; una fonte da segnalare mostra un avviso ad autore e revisore. Vale anche per i sottodomini."
    >
      <NoticeBox message={pick("message")} />
      <ErrorBox message={pick("error")} />

      {admin && (
        <Card className="mb-6">
          <CardHeader
            icon={<Plus />}
            title="Aggiungi una fonte"
            description="Scrivi il dominio (es. esempio.it) o incolla un link del sito: conta solo il dominio. Il motivo lo leggono autori e revisori."
          />
          <form action={addSource} className="grid items-end gap-4 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_200px]">
            <Field label="Dominio">
              <Input name="domain" required placeholder="esempio.it" autoComplete="off" />
            </Field>
            <Field label="Cosa succede">
              <Select name="level" defaultValue="segnala">
                <option value="segnala">Da segnalare (avviso)</option>
                <option value="blocca">Bloccata (non si pubblica)</option>
              </Select>
            </Field>
            <Field label="Motivo" className="sm:col-span-2">
              <Input name="reason" required minLength={3} maxLength={500} placeholder="Es. sito di disinformazione già smentito più volte" />
            </Field>
            <div className="sm:col-span-2">
              <button className={buttonClass("primary")}>
                <Plus aria-hidden />
                Aggiungi all&apos;elenco
              </button>
            </div>
          </form>
        </Card>
      )}

      {error ? (
        <Alert tone="error">Impossibile caricare l&apos;elenco delle fonti.</Alert>
      ) : !rows.length ? (
        <EmptyState
          icon={<ShieldAlert />}
          title="L'elenco è vuoto"
          description={
            admin
              ? "Aggiungi qui sopra le fonti da bloccare o da segnalare."
              : "La redazione non ha ancora bloccato o segnalato nessuna fonte."
          }
        />
      ) : (
        <Card>
          <CardHeader icon={<ShieldAlert />} title={`Fonti in elenco (${rows.length})`} />
          <ul className="divide-y">
            {rows.map((r) => (
              <li key={r.domain} className="flex flex-col gap-3 px-5 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{r.domain}</span>
                  <Pill className={cn(LEVEL_CLASS[r.level])}>
                    {r.level === "blocca" ? <Ban className="size-3" aria-hidden /> : <Flag className="size-3" aria-hidden />}
                    {LEVEL_LABELS[r.level]}
                  </Pill>
                  <span className="text-xs text-muted-foreground">aggiornata il {formatDate(r.updated_at)}</span>
                </div>
                {admin ? (
                  <form action={updateSource} className="grid items-end gap-3 sm:grid-cols-[200px_minmax(0,1fr)_auto_auto]">
                    <input type="hidden" name="domain" value={r.domain} />
                    <Field label="Cosa succede">
                      <Select name="level" defaultValue={r.level}>
                        <option value="segnala">Da segnalare (avviso)</option>
                        <option value="blocca">Bloccata (non si pubblica)</option>
                      </Select>
                    </Field>
                    <Field label="Motivo">
                      <Input name="reason" required minLength={3} maxLength={500} defaultValue={r.reason} />
                    </Field>
                    <button className={buttonClass("secondary", "sm")}>
                      <Save aria-hidden />
                      Salva
                    </button>
                    <button formAction={removeSource} className={buttonClass("danger", "sm")}>
                      <Trash2 aria-hidden />
                      Togli dall&apos;elenco
                    </button>
                  </form>
                ) : (
                  <p className="text-sm">{r.reason}</p>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </AppShell>
  );
}
