import Link from "next/link";
import { Suspense } from "react";
import {
  AppHeader,
  ErrorBox,
  NoticeBox,
  NotAllowed,
  PendingNotice,
} from "@/components/app-header";
import { StatusBadge } from "@/components/status-badge";
import { canWrite, getCurrentUser } from "@/lib/auth";
import { formatDate } from "@/lib/posts";
import { createClient } from "@/lib/supabase/server";

export default function ArticoliPage({ searchParams }: PageProps<"/articoli">) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-8">
      <Suspense fallback={<p>Caricamento…</p>}>
        <Articoli searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Articoli({ searchParams }: { searchParams: PageProps<"/articoli">["searchParams"] }) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const pick = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : undefined);
  const header = <AppHeader user={user} title="I miei articoli" />;

  if (user.role === "pending") return <>{header}<PendingNotice /></>;
  if (!canWrite(user)) {
    return <>{header}<NotAllowed text="Il tuo account non può scrivere articoli. Se ti serve, chiedilo all'amministratore." /></>;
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

  return (
    <>
      {header}
      <NoticeBox message={pick("message")} />
      <ErrorBox message={pick("error")} />
      <div>
        <Link
          href="/articoli/nuovo"
          className="inline-block rounded-md bg-neutral-900 px-4 py-2 text-white dark:bg-white dark:text-neutral-900"
        >
          Nuovo articolo
        </Link>
      </div>

      {posts.error ? (
        <p role="alert" className="text-red-700">Impossibile caricare gli articoli.</p>
      ) : !posts.data?.length ? (
        <p className="text-neutral-500">Non hai ancora scritto nessun articolo.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="border-b text-neutral-500">
            <tr>
              <th className="py-2">Titolo</th>
              <th>Stato</th>
              <th>Ultima modifica</th>
            </tr>
          </thead>
          <tbody>
            {posts.data.map((p) => (
              <tr key={p.id} className="border-b align-top last:border-0">
                <td className="py-2">
                  <Link href={`/articoli/${p.id}`} className="font-medium underline-offset-4 hover:underline">
                    {p.title || "(senza titolo)"}
                  </Link>
                  {notes.get(p.id) && (
                    <p className="mt-1 text-xs text-red-800">Da correggere: {notes.get(p.id)}</p>
                  )}
                </td>
                <td><StatusBadge status={p.status} /></td>
                <td>{formatDate(p.status === "publish" ? p.published_at : p.modified_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
