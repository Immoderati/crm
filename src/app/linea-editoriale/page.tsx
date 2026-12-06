import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, History, Pencil, ScrollText } from "lucide-react";
import {
  AppShell,
  ErrorBox,
  NoticeBox,
  NotAllowed,
  PendingNotice,
  ShellFallback,
} from "@/components/app-shell";
import { SimpleMarkdown } from "@/components/simple-markdown";
import { Alert, Avatar, Card, CardHeader, EmptyState, Pill, buttonClass } from "@/components/ui";
import { canWrite, getCurrentUser, isAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/posts";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

type Version = {
  id: number;
  content: string;
  note: string;
  created_at: string;
  author: { display_name: string | null } | { display_name: string | null }[] | null;
};

const who = (v: Version) => (Array.isArray(v.author) ? v.author[0] : v.author)?.display_name ?? "—";

export default function LineaEditorialePage(props: PageProps<"/linea-editoriale">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <LineaEditoriale {...props} />
    </Suspense>
  );
}

async function LineaEditoriale({ searchParams }: PageProps<"/linea-editoriale">) {
  const user = await getCurrentUser();
  const sp = await searchParams;
  const pick = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const shell = { user, active: "linea" as const, title: "Linea editoriale" };

  if (user.role === "pending") return <AppShell {...shell}><PendingNotice /></AppShell>;
  if (!canWrite(user)) {
    return <AppShell {...shell}><NotAllowed text="La linea editoriale la vedono autori, revisori e amministratori." /></AppShell>;
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("editorial_guidelines")
    .select("id, content, note, created_at, author:profiles(display_name)")
    .order("id", { ascending: false })
    .limit(50);
  const versions = (data ?? []) as Version[];
  const active = versions[0] ?? null;
  const wanted = Number(pick("versione"));
  const shown = Number.isSafeInteger(wanted) && wanted > 0 ? versions.find((v) => v.id === wanted) ?? null : active;
  const isOld = Boolean(shown && active && shown.id !== active.id);
  const admin = isAdmin(user);

  return (
    <AppShell
      {...shell}
      description="Le regole della redazione: come scriviamo e cosa deve rispettare ogni articolo. L'IA le usa nel primo filtro e nella revisione assistita."
      actions={
        admin ? (
          <Link href="/linea-editoriale/modifica" className={buttonClass("primary")}>
            <Pencil aria-hidden />
            {active?.content ? "Modifica" : "Scrivi la linea editoriale"}
          </Link>
        ) : undefined
      }
    >
      <NoticeBox message={pick("message")} />
      <ErrorBox message={pick("error")} />

      {error ? (
        <Alert tone="error">Impossibile caricare la linea editoriale.</Alert>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="flex min-w-0 flex-col gap-4">
            {pick("versione") && !shown && <Alert tone="warning">Questa versione non esiste.</Alert>}
            {isOld && shown && (
              <Alert tone="warning" title={`Stai guardando una versione vecchia (n. ${shown.id}).`}>
                <span className="flex flex-wrap items-center gap-3">
                  <span>Non è quella in uso adesso.</span>
                  <Link href="/linea-editoriale" className={buttonClass("secondary", "sm")}>
                    <ArrowLeft aria-hidden />
                    Vai alla versione attiva
                  </Link>
                  {admin && shown.content && (
                    <Link href={`/linea-editoriale/modifica?da=${shown.id}`} className={buttonClass("ghost", "sm")}>
                      Riprendi questa versione
                    </Link>
                  )}
                </span>
              </Alert>
            )}
            {!shown?.content ? (
              <EmptyState
                icon={<ScrollText />}
                title={shown ? "In questa versione la linea editoriale è vuota." : "La linea editoriale non è ancora stata scritta."}
                description={
                  admin
                    ? "Clicca \"Scrivi la linea editoriale\" in alto a destra."
                    : "Quando l'amministratore la scrive, la trovi qui. Intanto il primo filtro controlla ortografia, sintassi e fonti."
                }
              />
            ) : (
              <Card className="p-6 sm:p-10">
                <article className="mx-auto max-w-[70ch]">
                  <SimpleMarkdown text={shown.content} />
                </article>
                <p className="mx-auto mt-8 max-w-[70ch] border-t pt-4 text-xs text-muted-foreground">
                  Versione n. {shown.id} · scritta da {who(shown)} il {formatDate(shown.created_at)}
                </p>
              </Card>
            )}
          </div>

          <aside className="flex flex-col gap-6 lg:sticky lg:top-10">
            <Card>
              <CardHeader icon={<History />} title="Versioni" description="Chi l'ha cambiata e quando. La più recente è in uso." />
              {!versions.length ? (
                <p className="px-5 py-4 text-sm text-muted-foreground">Ancora nessuna versione.</p>
              ) : (
                <ol className="flex max-h-[60vh] flex-col overflow-y-auto py-2">
                  {versions.map((v) => (
                    <li key={v.id}>
                      <Link
                        href={v.id === active?.id ? "/linea-editoriale" : `/linea-editoriale?versione=${v.id}`}
                        aria-current={v.id === shown?.id ? "page" : undefined}
                        className={cn(
                          "flex flex-col gap-1 px-5 py-2.5 text-sm hover:bg-accent",
                          v.id === shown?.id && "bg-accent",
                        )}
                      >
                        <span className="flex items-center gap-2 font-medium">
                          Versione n. {v.id}
                          {v.id === active?.id && (
                            <Pill className="border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                              In uso
                            </Pill>
                          )}
                          {!v.content && <Pill>Vuota</Pill>}
                        </span>
                        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Avatar name={who(v)} className="size-4 text-[8px]" />
                          {who(v)} · {formatDate(v.created_at)}
                        </span>
                        {v.note && <span className="text-xs text-muted-foreground">“{v.note}”</span>}
                      </Link>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </aside>
        </div>
      )}
    </AppShell>
  );
}
