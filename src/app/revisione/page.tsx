import Link from "next/link";
import { Suspense } from "react";
import { Ban, Bot, ChevronRight, Clock, Flag, PartyPopper } from "lucide-react";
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
import type { AiVerdict } from "@/lib/ai/types";
import { formatDate } from "@/lib/posts";
import { cn } from "@/lib/utils";

// Esito del primo filtro IA mostrato accanto a ogni articolo.
const AI_BADGES: Record<AiVerdict | "none", { label: string; className: string }> = {
  pass: {
    label: "Controllo IA superato",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200",
  },
  fail: {
    label: "Controllo IA non superato",
    className: "border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200",
  },
  unavailable: { label: "Senza controllo IA (non attivo)", className: "" },
  error: {
    label: "Senza controllo IA (non rispondeva)",
    className: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200",
  },
  none: { label: "Nessun controllo IA", className: "" },
};
import { createClient } from "@/lib/supabase/server";
import { findListed } from "@/lib/sources/domains";
import { loadSourceList } from "@/lib/sources/server";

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
    .select("id, title, excerpt, content, modified_at, author:authors(display_name, profile_id)")
    .eq("post_type", "post")
    .eq("status", "pending")
    .order("modified_at", { ascending: true })
    .limit(200);

  // Ultimo controllo IA di ogni articolo in coda.
  const verdicts = new Map<number, AiVerdict>();
  if (posts?.length) {
    const { data: checks } = await supabase
      .from("post_ai_checks")
      .select("post_id, verdict, id")
      .in("post_id", posts.map((p) => p.id))
      .order("id", { ascending: false });
    for (const c of checks ?? []) {
      if (!verdicts.has(c.post_id)) verdicts.set(c.post_id, c.verdict as AiVerdict);
    }
  }

  // Articoli scritti dall'IA (articolo del giorno).
  const dailyIds = new Set<number>();
  if (posts?.length) {
    const { data: daily } = await supabase
      .from("daily_articles")
      .select("post_id")
      .in("post_id", posts.map((p) => p.id));
    for (const d of daily ?? []) if (d.post_id) dailyIds.add(d.post_id);
  }

  // Fonti bloccate o da segnalare (elenco della redazione) in ogni articolo.
  const sourceList = posts?.length ? await loadSourceList(supabase) : [];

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
                        {dailyIds.has(p.id) && (
                          <Pill className="border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-200">
                            <Bot className="size-3" aria-hidden />
                            Scritto dall&apos;IA
                          </Pill>
                        )}
                        {(() => {
                          const b = AI_BADGES[verdicts.get(p.id) ?? "none"];
                          return (
                            <Pill className={cn(b.className)}>
                              <Bot className="size-3" aria-hidden />
                              {b.label}
                            </Pill>
                          );
                        })()}
                        {(() => {
                          const hits = findListed(p, sourceList);
                          if (!hits.length) return null;
                          const blocked = hits.some((h) => h.level === "blocca");
                          return (
                            <Pill
                              className={cn(
                                blocked
                                  ? "border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
                                  : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200",
                              )}
                            >
                              {blocked ? <Ban className="size-3" aria-hidden /> : <Flag className="size-3" aria-hidden />}
                              {blocked ? "Fonte bloccata" : "Fonte da segnalare"}
                            </Pill>
                          );
                        })()}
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
