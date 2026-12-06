import Link from "next/link";
import { Suspense } from "react";
import { ChevronRight, Clock, PartyPopper } from "lucide-react";
import {
  AppShell,
  ErrorBox,
  NoticeBox,
  NotAllowed,
  PendingNotice,
  ShellFallback,
} from "@/components/app-shell";
import { StatusBadge } from "@/components/status-badge";
import { Alert, Avatar, Card, EmptyState, Pill } from "@/components/ui";
import { canReview, getCurrentUser } from "@/lib/auth";
import { formatDate } from "@/lib/posts";
import { createClient } from "@/lib/supabase/server";

export default function RevisionePage({ searchParams }: PageProps<"/revisione">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Revisione searchParams={searchParams} />
    </Suspense>
  );
}

async function Revisione({ searchParams }: { searchParams: PageProps<"/revisione">["searchParams"] }) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const pick = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : undefined);
  const shell = { user, active: "revisione" as const, title: "Da revisionare" };

  if (user.role === "pending") return <AppShell {...shell}><PendingNotice /></AppShell>;
  if (!canReview(user)) {
    return <AppShell {...shell}><NotAllowed text="Solo i revisori vedono questa pagina." /></AppShell>;
  }

  const supabase = await createClient();
  const { data: posts, error } = await supabase
    .from("posts")
    .select("id, title, modified_at, author:authors(display_name, profile_id)")
    .eq("post_type", "post")
    .eq("status", "pending")
    .order("modified_at", { ascending: true })
    .limit(200);

  const n = posts?.length ?? 0;
  return (
    <AppShell
      {...shell}
      description={
        n
          ? `${n === 1 ? "1 articolo aspetta" : `${n} articoli aspettano`} una revisione. I più vecchi sono in alto.`
          : "Gli articoli mandati in revisione dagli autori compaiono qui."
      }
    >
      <NoticeBox message={pick("message")} />
      <ErrorBox message={pick("error")} />
      {error ? (
        <Alert tone="error">Impossibile caricare gli articoli.</Alert>
      ) : !posts.length ? (
        <EmptyState
          icon={<PartyPopper />}
          title="Nessun articolo da revisionare. Ottimo lavoro!"
          description="Quando un autore manda un articolo in revisione, lo trovi qui."
        />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y">
            {posts.map((p) => {
              const author = Array.isArray(p.author) ? p.author[0] : p.author;
              return (
                <li key={p.id}>
                  <Link
                    href={`/articoli/${p.id}`}
                    className="group flex items-center gap-4 px-5 py-4 outline-none transition-colors hover:bg-accent/60 focus-visible:bg-accent"
                  >
                    <Avatar name={author?.display_name} className="size-9" />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 font-medium">
                        <span className="truncate group-hover:underline group-hover:underline-offset-4">
                          {p.title || "(senza titolo)"}
                        </span>
                        {author?.profile_id === user.id && <Pill>(tuo)</Pill>}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span>{author?.display_name ?? "—"}</span>
                        <span className="flex items-center gap-1">
                          <Clock className="size-3" aria-hidden />
                          Mandato il {formatDate(p.modified_at)}
                        </span>
                      </p>
                    </div>
                    <StatusBadge status="pending" className="hidden sm:inline-flex" />
                    <ChevronRight
                      className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </AppShell>
  );
}
