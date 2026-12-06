import { Suspense } from "react";
import {
  AppHeader,
  ErrorBox,
  NoticeBox,
  NotAllowed,
  PendingNotice,
} from "@/components/app-header";
import { PostFields } from "@/components/post-form";
import { StatusBadge } from "@/components/status-badge";
import { canReview, getCurrentUser, isAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/posts";
import { createClient } from "@/lib/supabase/server";
import {
  approve,
  deleteDraft,
  sendBack,
  submitForReview,
  updateDraft,
} from "../actions";

const ACTION_LABELS: Record<string, string> = {
  submitted: "Mandato in revisione",
  approved: "Approvato e pubblicato",
  changes_requested: "Rimandato all'autore",
};

const primary =
  "rounded-md bg-neutral-900 px-4 py-2 text-white dark:bg-white dark:text-neutral-900";
const secondary = "rounded-md border px-4 py-2";

export default function ArticoloPage(props: PageProps<"/articoli/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-8">
      <Suspense fallback={<p>Caricamento…</p>}>
        <Articolo {...props} />
      </Suspense>
    </main>
  );
}

async function Articolo({ params, searchParams }: PageProps<"/articoli/[id]">) {
  const user = await getCurrentUser();
  const { id: rawId } = await params;
  const sp = await searchParams;
  const pick = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const id = Number(rawId);

  if (user.role === "pending") {
    return <><AppHeader user={user} title="Articolo" /><PendingNotice /></>;
  }

  const supabase = await createClient();
  const { data: post } = Number.isSafeInteger(id)
    ? await supabase
        .from("posts")
        .select("id, title, excerpt, content, status, published_at, modified_at, author:authors(display_name, profile_id)")
        .eq("id", id)
        .maybeSingle()
    : { data: null };

  if (!post) {
    return (
      <>
        <AppHeader user={user} title="Articolo" />
        <NotAllowed text="Articolo non trovato, oppure non hai il permesso di vederlo." />
      </>
    );
  }

  const author = Array.isArray(post.author) ? post.author[0] : post.author;
  const mine = author?.profile_id === user.id;
  const { data: reviews } = await supabase
    .from("post_reviews")
    .select("id, action, note, created_at, actor:profiles(display_name)")
    .eq("post_id", post.id)
    .order("created_at", { ascending: false });

  const lastReview = reviews?.[0];
  const correction =
    post.status === "draft" && lastReview?.action === "changes_requested" ? lastReview.note : null;
  const editable = mine && post.status === "draft";
  const reviewable = post.status === "pending" && canReview(user) && (!mine || isAdmin(user));

  return (
    <>
      <AppHeader user={user} title={post.title || "(senza titolo)"} />
      <div className="flex flex-wrap items-center gap-3 text-sm text-neutral-600">
        <StatusBadge status={post.status} />
        <span>Autore: {author?.display_name ?? "—"}</span>
        {post.status === "publish" && <span>Pubblicato il {formatDate(post.published_at)}</span>}
      </div>
      <NoticeBox message={pick("message")} />
      <ErrorBox message={pick("error")} />

      {correction && (
        <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <p className="font-medium">Il revisore chiede queste correzioni:</p>
          <p className="mt-1 whitespace-pre-wrap">{correction}</p>
        </div>
      )}

      {editable ? (
        <>
          <form action={updateDraft} className="flex flex-col gap-4">
            <input type="hidden" name="id" value={post.id} />
            <PostFields title={post.title} excerpt={post.excerpt} content={post.content} />
            <div className="flex flex-wrap gap-3">
              <button className={secondary}>Salva bozza</button>
              <button formAction={submitForReview} className={primary}>
                Manda in revisione
              </button>
            </div>
          </form>
          <form action={deleteDraft} className="flex flex-wrap items-center gap-3 border-t pt-4 text-sm">
            <input type="hidden" name="id" value={post.id} />
            <label className="flex items-center gap-2">
              <input type="checkbox" name="confirm" required />
              Sì, voglio eliminare questa bozza
            </label>
            <button className="rounded-md border border-red-300 px-3 py-1 text-red-800">
              Elimina bozza
            </button>
          </form>
        </>
      ) : (
        <>
          {post.status === "pending" && mine && (
            <p className="rounded-md bg-amber-50 p-4 text-sm text-amber-900">
              L&apos;articolo è in revisione. Non puoi modificarlo finché un revisore non risponde.
            </p>
          )}
          <article className="flex flex-col gap-4 rounded-lg border p-6">
            {post.excerpt && <p className="italic text-neutral-600">{post.excerpt}</p>}
            <div className="whitespace-pre-wrap font-serif text-base leading-relaxed">
              {post.content || "(testo vuoto)"}
            </div>
          </article>
        </>
      )}

      {post.status === "pending" && canReview(user) && mine && !isAdmin(user) && (
        <p className="rounded-md bg-neutral-100 p-4 text-sm">
          Questo è un tuo articolo: deve approvarlo un altro revisore.
        </p>
      )}

      {reviewable && (
        <form action={approve} className="flex flex-col gap-3 rounded-lg border p-4">
          <h2 className="font-medium">La tua revisione</h2>
          <input type="hidden" name="id" value={post.id} />
          <label className="flex flex-col gap-1 text-sm">
            Nota per l&apos;autore (obbligatoria se rimandi l&apos;articolo)
            <textarea name="note" rows={4} className="rounded-md border px-3 py-2" />
          </label>
          <div className="flex flex-wrap gap-3">
            <button className={primary}>Approva e pubblica</button>
            <button formAction={sendBack} className={secondary}>
              Rimanda all&apos;autore
            </button>
          </div>
        </form>
      )}

      {!!reviews?.length && (
        <section className="flex flex-col gap-2 text-sm">
          <h2 className="font-medium">Storico</h2>
          <ul className="flex flex-col gap-2">
            {reviews.map((r) => {
              const actor = Array.isArray(r.actor) ? r.actor[0] : r.actor;
              return (
                <li key={r.id} className="border-l-2 pl-3">
                  <span className="text-neutral-500">{formatDate(r.created_at)}</span> ·{" "}
                  {ACTION_LABELS[r.action] ?? r.action} da {actor?.display_name ?? "—"}
                  {r.note && <p className="whitespace-pre-wrap text-neutral-700">“{r.note}”</p>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
