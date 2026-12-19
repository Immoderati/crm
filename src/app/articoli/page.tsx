import Link from "next/link";
import { Suspense } from "react";
import { Bot, ChevronRight, FilePen, MessageSquareWarning, Plus } from "lucide-react";
import {
  AppShell,
  ErrorBox,
  NoticeBox,
  NotAllowed,
  PendingNotice,
  ShellFallback,
} from "@/components/app-shell";
import { StatusBadge } from "@/components/status-badge";
import { Alert, Card, EmptyState, buttonClass } from "@/components/ui";
import { canReview, canWrite, getCurrentUser } from "@/lib/auth";
import { STATUS_LABELS, STATUS_STYLES, formatDate } from "@/lib/posts";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export default function ArticoliPage({ searchParams }: PageProps<"/articoli">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Articoli searchParams={searchParams} />
    </Suspense>
  );
}

async function Articoli({ searchParams }: { searchParams: PageProps<"/articoli">["searchParams"] }) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const pick = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : undefined);
  const shell = { user, active: "articoli" as const, title: "I miei articoli" };

  if (user.role === "pending") return <AppShell {...shell}><PendingNotice /></AppShell>;
  if (!canWrite(user)) {
    return (
      <AppShell {...shell}>
        <NotAllowed text="Il tuo account non può scrivere articoli. Se ti serve, chiedilo all'amministratore." />
      </AppShell>
    );
  }

  const supabase = await createClient();
  const { data: me } = await supabase.from("authors").select("id").eq("profile_id", user.id).maybeSingle();

  const posts = me
    ? await supabase
        .from("posts")
        .select("id, title, status, modified_at, published_at")
        .eq("post_type", "post")
        .eq("author_id", me.id)
        .order("updated_at", { ascending: false })
        .limit(200)
    : { data: [], error: null };

  // Ultima nota di correzione per le bozze rimandate.
  const draftIds = (posts.data ?? []).filter((p) => p.status === "draft").map((p) => p.id);
  const notes = new Map<number, string>();
  if (draftIds.length) {
    const { data: reviews } = await supabase
      .from("post_reviews")
      .select("post_id, action, note, created_at")
      .in("post_id", draftIds)
      .order("created_at", { ascending: false });
    for (const r of reviews ?? []) {
      if (!notes.has(r.post_id)) notes.set(r.post_id, r.action === "changes_requested" ? r.note : "");
    }
  }

  // Revisori e admin: anche le bozze della Redazione IA (nessun autore con
  // account), rimandate indietro e ancora da correggere.
  let aiDrafts: { id: number; title: string; modified_at: string }[] = [];
  const aiNotes = new Map<number, string>();
  if (canReview(user)) {
    const { data: daily } = await supabase.from("daily_articles").select("post_id").not("post_id", "is", null);
    const ids = [...new Set((daily ?? []).map((d) => d.post_id as number))];
    if (ids.length) {
      const { data } = await supabase
        .from("posts")
        .select("id, title, modified_at, author:authors(profile_id)")
        .in("id", ids)
        .eq("status", "draft")
        .order("modified_at", { ascending: false });
      aiDrafts = (data ?? []).filter((p) => {
        const a = Array.isArray(p.author) ? p.author[0] : p.author;
        return !a?.profile_id;
      });
      if (aiDrafts.length) {
        const { data: reviews } = await supabase
          .from("post_reviews")
          .select("post_id, action, note")
          .in("post_id", aiDrafts.map((p) => p.id))
          .order("created_at", { ascending: false });
        for (const r of reviews ?? []) {
          if (!aiNotes.has(r.post_id)) aiNotes.set(r.post_id, r.action === "changes_requested" ? r.note : "");
        }
      }
    }
  }

  const list = posts.data ?? [];
  const counts = (["draft", "pending", "publish"] as const).map((s) => ({
    status: s,
    count: list.filter((p) => p.status === s).length,
  }));
  const newButton = (
    <Link href="/articoli/nuovo" className={buttonClass("primary")}>
      <Plus aria-hidden />
      Nuovo articolo
    </Link>
  );

  return (
    <AppShell
      {...shell}
      description="Le tue bozze, gli articoli in revisione e quelli pubblicati."
      actions={newButton}
    >
      <NoticeBox message={pick("message")} />
      <ErrorBox message={pick("error")} />

      {posts.error ? (
        <Alert tone="error">Impossibile caricare gli articoli.</Alert>
      ) : !list.length && !aiDrafts.length ? (
        <EmptyState
          icon={<FilePen />}
          title="Non hai ancora scritto nessun articolo."
          description="Inizia con una bozza: puoi salvarla e tornarci quando vuoi."
          action={newButton}
        />
      ) : (
        <>
          {aiDrafts.length > 0 && (
            <Card className="overflow-hidden">
              <div className="flex items-center gap-2 border-b bg-muted/50 px-5 py-2.5 text-sm font-medium">
                <Bot className="size-4" aria-hidden />
                Bozze della Redazione IA da correggere
              </div>
              <ul className="divide-y">
                {aiDrafts.map((p) => (
                  <li key={p.id}>
                    <Link
                      href={`/articoli/${p.id}`}
                      className="group flex items-center gap-4 px-5 py-4 outline-none transition-colors hover:bg-accent/60 focus-visible:bg-accent"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium group-hover:underline group-hover:underline-offset-4">
                          {p.title || "(senza titolo)"}
                        </p>
                        {aiNotes.get(p.id) && (
                          <p className="mt-1.5 flex items-start gap-1.5 text-xs text-red-700 dark:text-red-300">
                            <MessageSquareWarning className="mt-px size-3.5 shrink-0" aria-hidden />
                            <span className="line-clamp-2">Da correggere: {aiNotes.get(p.id)}</span>
                          </p>
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground">{formatDate(p.modified_at)}</span>
                      <ChevronRight
                        className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                        aria-hidden
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <dl className="grid grid-cols-3 gap-3">
            {counts.map((c) => (
              <Card key={c.status} className="px-4 py-3">
                <dt className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <span aria-hidden className={cn("size-2 rounded-full", STATUS_STYLES[c.status].dot)} />
                  {STATUS_LABELS[c.status]}
                </dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums">{c.count}</dd>
              </Card>
            ))}
          </dl>

          <Card className="overflow-hidden">
            <div className="hidden grid-cols-[1fr_130px_170px_20px] gap-4 border-b bg-muted/50 px-5 py-2.5 text-xs font-medium text-muted-foreground md:grid">
              <span>Titolo</span>
              <span>Stato</span>
              <span>Ultima modifica</span>
              <span />
            </div>
            <ul className="divide-y">
              {list.map((p) => {
                const note = notes.get(p.id);
                return (
                  <li key={p.id}>
                    <Link
                      href={`/articoli/${p.id}`}
                      className="group grid grid-cols-[1fr_20px] items-center gap-x-4 gap-y-2 px-5 py-4 outline-none transition-colors hover:bg-accent/60 focus-visible:bg-accent md:grid-cols-[1fr_130px_170px_20px]"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium group-hover:underline group-hover:underline-offset-4">
                          {p.title || "(senza titolo)"}
                        </p>
                        {note && (
                          <p className="mt-1.5 flex items-start gap-1.5 text-xs text-red-700 dark:text-red-300">
                            <MessageSquareWarning className="mt-px size-3.5 shrink-0" aria-hidden />
                            <span className="line-clamp-2">Da correggere: {note}</span>
                          </p>
                        )}
                      </div>
                      <ChevronRight
                        className="row-span-2 size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 md:order-last md:row-span-1"
                        aria-hidden
                      />
                      <div className="col-start-1 flex flex-wrap items-center gap-3 md:contents">
                        <span>
                          <StatusBadge status={p.status} />
                        </span>
                        <span className="text-xs text-muted-foreground md:text-sm">
                          {formatDate(p.status === "publish" ? p.published_at : p.modified_at)}
                        </span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
        </>
      )}
    </AppShell>
  );
}
