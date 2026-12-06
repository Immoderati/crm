import Link from "next/link";
import { Suspense } from "react";
import {
  AppHeader,
  ErrorBox,
  NoticeBox,
  NotAllowed,
  PendingNotice,
} from "@/components/app-header";
import { canReview, getCurrentUser } from "@/lib/auth";
import { formatDate } from "@/lib/posts";
import { createClient } from "@/lib/supabase/server";

export default function RevisionePage({ searchParams }: PageProps<"/revisione">) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-8">
      <Suspense fallback={<p>Caricamento…</p>}>
        <Revisione searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Revisione({ searchParams }: { searchParams: PageProps<"/revisione">["searchParams"] }) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const pick = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : undefined);
  const header = <AppHeader user={user} title="Da revisionare" />;

  if (user.role === "pending") return <>{header}<PendingNotice /></>;
  if (!canReview(user)) {
    return <>{header}<NotAllowed text="Solo i revisori vedono questa pagina." /></>;
  }

  const supabase = await createClient();
  const { data: posts, error } = await supabase
    .from("posts")
    .select("id, title, modified_at, author:authors(display_name, profile_id)")
    .eq("post_type", "post")
    .eq("status", "pending")
    .order("modified_at", { ascending: true })
    .limit(200);

  return (
    <>
      {header}
      <NoticeBox message={pick("message")} />
      <ErrorBox message={pick("error")} />
      {error ? (
        <p role="alert" className="text-red-700">Impossibile caricare gli articoli.</p>
      ) : !posts.length ? (
        <p className="text-neutral-500">Nessun articolo da revisionare. Ottimo lavoro!</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="border-b text-neutral-500">
            <tr>
              <th className="py-2">Titolo</th>
              <th>Autore</th>
              <th>Mandato il</th>
            </tr>
          </thead>
          <tbody>
            {posts.map((p) => {
              const author = Array.isArray(p.author) ? p.author[0] : p.author;
              return (
                <tr key={p.id} className="border-b last:border-0">
                  <td className="py-2">
                    <Link href={`/articoli/${p.id}`} className="font-medium underline-offset-4 hover:underline">
                      {p.title || "(senza titolo)"}
                    </Link>
                    {author?.profile_id === user.id && (
                      <span className="ml-2 text-xs text-neutral-500">(tuo)</span>
                    )}
                  </td>
                  <td>{author?.display_name ?? "—"}</td>
                  <td>{formatDate(p.modified_at)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}
