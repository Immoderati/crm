import Link from "next/link";
import { Suspense } from "react";
import { Archive, ChevronLeft, ChevronRight, ExternalLink, Search } from "lucide-react";
import { AppShell, NotAllowed, PendingNotice, ShellFallback } from "@/components/app-shell";
import { Alert, Card, EmptyState, buttonClass } from "@/components/ui";
import { canWrite, getCurrentUser } from "@/lib/auth";
import { formatDate } from "@/lib/posts";
import { paths } from "@/lib/public/site";
import { createClient } from "@/lib/supabase/server";

const PAGE = 50;

export default function ArchivioPage({ searchParams }: PageProps<"/archivio">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Archivio searchParams={searchParams} />
    </Suspense>
  );
}

async function Archivio({ searchParams }: { searchParams: PageProps<"/archivio">["searchParams"] }) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const q = (typeof params.q === "string" ? params.q : "").trim().slice(0, 100);
  const page = Math.max(1, Math.floor(Number(typeof params.p === "string" ? params.p : 1)) || 1);
  const shell = { user, active: "archivio" as const, title: "Archivio" };

  if (user.role === "pending") return <AppShell {...shell}><PendingNotice /></AppShell>;
  if (!canWrite(user)) {
    return <AppShell {...shell}><NotAllowed text="Solo chi scrive o revisiona vede l'archivio." /></AppShell>;
  }

  const supabase = await createClient();
  let query = supabase
    .from("posts")
    .select("id, slug, title, published_at, author:authors(display_name)", { count: "exact" })
    .eq("post_type", "post")
    .eq("status", "publish")
    .eq("password", "");
  // "%" e "_" nella ricerca valgono come lettere normali.
  if (q) query = query.ilike("title", `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  const { data, count, error } = await query
    .order("published_at", { ascending: false, nullsFirst: false })
    .order("id", { ascending: false })
    .range((page - 1) * PAGE, page * PAGE - 1);

  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const href = (p: number) => `/archivio?${new URLSearchParams({ ...(q ? { q } : {}), p: String(p) })}`;

  return (
    <AppShell {...shell} description={`Tutti gli articoli pubblicati (${total.toLocaleString("it-IT")}), anche quelli degli altri autori.`}>
      <form action="/archivio" className="flex gap-2">
        <label className="relative flex-1">
          <span className="sr-only">Cerca per titolo</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            name="q"
            defaultValue={q}
            maxLength={100}
            placeholder="Cerca per titolo"
            className="h-10 w-full rounded-md border bg-card pl-9 pr-3 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          />
        </label>
        <button type="submit" className={buttonClass("primary")}>Cerca</button>
      </form>

      {error ? (
        <Alert tone="error">Impossibile caricare l&apos;archivio.</Alert>
      ) : !data?.length ? (
        <EmptyState
          icon={<Archive />}
          title={q ? "Nessun articolo con questo titolo." : "L’archivio è vuoto."}
          description={q ? "Prova con meno parole." : undefined}
        />
      ) : (
        <>
          <Card className="overflow-hidden">
            <ul className="divide-y">
              {data.map((p) => {
                const author = Array.isArray(p.author) ? p.author[0] : p.author;
                return (
                  <li key={p.id} className="flex items-center gap-4 px-5 py-3.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{p.title || "(senza titolo)"}</p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {[author?.display_name, formatDate(p.published_at)].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <Link
                      href={paths.post(p.slug)}
                      className="inline-flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      Apri sul sito
                      <ExternalLink className="size-3.5" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
          <nav aria-label="Pagine" className="flex items-center justify-between text-sm">
            {page > 1 ? (
              <Link href={href(page - 1)} className={buttonClass("secondary")}>
                <ChevronLeft aria-hidden /> Più recenti
              </Link>
            ) : <span />}
            <span className="text-muted-foreground tabular-nums">Pagina {page} di {pages}</span>
            {page < pages ? (
              <Link href={href(page + 1)} className={buttonClass("secondary")}>
                Più vecchi <ChevronRight aria-hidden />
              </Link>
            ) : <span />}
          </nav>
        </>
      )}
    </AppShell>
  );
}
