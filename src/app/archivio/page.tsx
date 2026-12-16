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
  const authorParam = typeof params.autore === "string" ? Number(params.autore) : NaN;
  const authorId = Number.isInteger(authorParam) && authorParam > 0 ? authorParam : null;
  const oldestFirst = params.ordine === "vecchi";
  const page = Math.max(1, Math.floor(Number(typeof params.p === "string" ? params.p : 1)) || 1);
  const shell = { user, active: "archivio" as const, title: "Archivio" };

  if (user.role === "pending") return <AppShell {...shell}><PendingNotice /></AppShell>;
  if (!canWrite(user)) {
    return <AppShell {...shell}><NotAllowed text="Solo chi scrive o revisiona vede l'archivio." /></AppShell>;
  }

  const supabase = await createClient();
  // Autori che hanno almeno un articolo pubblicato (per il filtro).
  const { data: authorRows } = await supabase
    .from("authors")
    .select("id, display_name, posts!inner(id)")
    .eq("posts.post_type", "post")
    .eq("posts.status", "publish")
    .eq("posts.password", "")
    .limit(1, { referencedTable: "posts" })
    .order("display_name");
  const authors = (authorRows ?? []).map((a) => ({ id: a.id as number, name: (a.display_name as string | null) || "(senza nome)" }));

  let query = supabase
    .from("posts")
    .select("id, slug, title, published_at, author:authors(display_name)", { count: "exact" })
    .eq("post_type", "post")
    .eq("status", "publish")
    .eq("password", "");
  // "%" e "_" nella ricerca valgono come lettere normali.
  if (q) query = query.ilike("title", `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  if (authorId) query = query.eq("author_id", authorId);
  const { data, count, error } = await query
    .order("published_at", { ascending: oldestFirst, nullsFirst: false })
    .order("id", { ascending: oldestFirst })
    .range((page - 1) * PAGE, page * PAGE - 1);

  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const href = (p: number) =>
    `/archivio?${new URLSearchParams({
      ...(q ? { q } : {}),
      ...(authorId ? { autore: String(authorId) } : {}),
      ...(oldestFirst ? { ordine: "vecchi" } : {}),
      p: String(p),
    })}`;
  const filtered = !!q || !!authorId;
  const selectClass =
    "h-10 rounded-md border bg-card px-3 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring";

  return (
    <AppShell {...shell} description={`Tutti gli articoli pubblicati (${total.toLocaleString("it-IT")}), anche quelli degli altri autori.`}>
      <form action="/archivio" className="flex flex-col gap-2 md:flex-row">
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
        <label>
          <span className="sr-only">Filtra per autore</span>
          <select name="autore" defaultValue={authorId ? String(authorId) : ""} className={`${selectClass} w-full md:w-56`}>
            <option value="">Tutti gli autori</option>
            {authors.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Ordina per data</span>
          <select name="ordine" defaultValue={oldestFirst ? "vecchi" : "recenti"} className={`${selectClass} w-full md:w-48`}>
            <option value="recenti">Prima i più recenti</option>
            <option value="vecchi">Prima i più vecchi</option>
          </select>
        </label>
        <button type="submit" className={buttonClass("primary")}>Applica</button>
      </form>

      {error ? (
        <Alert tone="error">Impossibile caricare l&apos;archivio.</Alert>
      ) : !data?.length ? (
        <EmptyState
          icon={<Archive />}
          title={filtered ? "Nessun articolo con questi filtri." : "L’archivio è vuoto."}
          description={filtered ? "Prova con meno parole o scegli «Tutti gli autori»." : undefined}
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
