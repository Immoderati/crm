import Link from "next/link";
import { Suspense } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Globe,
  History,
  Send,
  Save,
  Trash2,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import {
  AppShell,
  ErrorBox,
  NoticeBox,
  NotAllowed,
  PendingNotice,
  ShellFallback,
} from "@/components/app-shell";
import { AiReport } from "@/components/ai-report";
import { AiReviewReport } from "@/components/ai-review-report";
import { ListedSourcesAlert, SourceCheck } from "@/components/source-check";
import { FormPending } from "@/components/form-pending";
import { SimpleMarkdown } from "@/components/simple-markdown";
import { PostFields } from "@/components/post-form";
import { TermPicker } from "@/components/term-picker";
import { StatusBadge } from "@/components/status-badge";
import { DailyArticleBox, type DailyInfo } from "@/components/daily-article-box";
import { TransformNotes, type AppliedTransform } from "@/components/transform-notes";
import { Alert, Avatar, Card, CardHeader, Field, Textarea, buttonClass } from "@/components/ui";
import { canReview, getCurrentUser, isAdmin } from "@/lib/auth";
import { contentHash } from "@/lib/ai/check";
import { findPlaceholders } from "@/lib/ai/transform-text";
import { loadActiveGuidelines } from "@/lib/ai/guidelines";
import { AI_CHECK_COLUMNS, type AiCheck, type AiReview } from "@/lib/ai/types";
import { formatDate } from "@/lib/posts";
import { ShareButton } from "@/components/public/share";
import { absolute, paths } from "@/lib/public/site";
import { createClient } from "@/lib/supabase/server";
import { latestLinkCheck, listedSources } from "@/lib/sources/server";
import { loadCategories, loadPostTerms } from "@/lib/terms/server";
import { cn } from "@/lib/utils";
import {
  approve,
  deleteDraft,
  openTransform,
  sendBack,
  submitForReview,
  updateDraft,
  updateTerms,
} from "../actions";

const ACTIONS: Record<string, { label: string; icon: LucideIcon; tone: string }> = {
  submitted: {
    label: "Mandato in revisione",
    icon: Send,
    tone: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  },
  approved: {
    label: "Approvato e pubblicato",
    icon: CheckCircle2,
    tone: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  },
  changes_requested: {
    label: "Rimandato all'autore",
    icon: Undo2,
    tone: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300",
  },
};

// Il controllo IA ("Manda in revisione", "Controlla ora") può durare fino a
// ~50 secondi, la revisione assistita (modello grande) fino a ~150.
// 300 è il massimo di Vercel Hobby con Fluid compute.
export const maxDuration = 300;

export default function ArticoloPage(props: PageProps<"/articoli/[id]">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Articolo {...props} />
    </Suspense>
  );
}

async function Articolo({ params, searchParams }: PageProps<"/articoli/[id]">) {
  const user = await getCurrentUser();
  const { id: rawId } = await params;
  const sp = await searchParams;
  const pick = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const id = Number(rawId);

  if (user.role === "pending") {
    return <AppShell user={user} title="Articolo"><PendingNotice /></AppShell>;
  }

  const supabase = await createClient();
  const { data: post } = Number.isSafeInteger(id)
    ? await supabase
        .from("posts")
        .select("id, slug, title, excerpt, content, status, published_at, modified_at, author:authors(display_name, profile_id)")
        .eq("id", id)
        .maybeSingle()
    : { data: null };

  if (!post) {
    return (
      <AppShell user={user} title="Articolo">
        <NotAllowed text="Articolo non trovato, oppure non hai il permesso di vederlo." />
      </AppShell>
    );
  }

  const author = Array.isArray(post.author) ? post.author[0] : post.author;
  const mine = author?.profile_id === user.id;
  const { data: reviews } = await supabase
    .from("post_reviews")
    .select("id, action, note, created_at, actor:profiles(display_name)")
    .eq("post_id", post.id)
    .order("created_at", { ascending: false });

  const { data: checkRows } = await supabase
    .from("post_ai_checks")
    .select(AI_CHECK_COLUMNS)
    .eq("post_id", post.id)
    .order("id", { ascending: false })
    .limit(1);
  const aiCheck = (checkRows?.[0] ?? null) as AiCheck | null;
  const aiStale = aiCheck ? aiCheck.content_hash !== contentHash(post) : false;

  // "Trasforma in articolo": l'ultima bozza usata (non annullata) con gli
  // appunti originali. La vedono l'autore e i revisori.
  const { data: transformRows } = await supabase
    .from("post_transforms")
    .select("id, notes_title, notes_excerpt, notes_content, applied_at")
    .eq("post_id", post.id)
    .eq("status", "applied")
    .order("id", { ascending: false })
    .limit(1);
  const applied = (transformRows?.[0] ?? null) as AppliedTransform | null;
  // Articolo del giorno scritto dall'IA: lo vedono solo i revisori.
  let daily: DailyInfo | null = null;
  if (canReview(user)) {
    const { data: d } = await supabase
      .from("daily_articles")
      .select("day, topic, reason, trends, sources, warnings")
      .eq("post_id", post.id)
      .eq("status", "ok")
      .maybeSingle();
    daily = (d as DailyInfo | null) ?? null;
  }
  const [categories, postTerms] = await Promise.all([loadCategories(supabase), loadPostTerms(supabase, post.id)]);
  const openMarks = findPlaceholders(`${post.title}\n${post.excerpt}\n${post.content}`).length;

  const lastReview = reviews?.[0];
  const correction =
    post.status === "draft" && lastReview?.action === "changes_requested" ? lastReview.note : null;
  // Bozza della Redazione IA (senza autore con account): la modifica un revisore.
  const aiDraft = post.status === "draft" && canReview(user) && !author?.profile_id && daily !== null;
  const editable = (mine || aiDraft) && post.status === "draft";
  const reviewable = post.status === "pending" && canReview(user) && (!mine || isAdmin(user));

  // Revisione assistita: solo per i revisori, sugli articoli non in bozza.
  let aiReview: AiReview | null = null;
  let hasGuidelines = false;
  if (canReview(user) && post.status !== "draft") {
    const { data: reviewRows } = await supabase
      .from("post_ai_reviews")
      .select("*")
      .eq("post_id", post.id)
      .order("id", { ascending: false })
      .limit(1);
    aiReview = (reviewRows?.[0] ?? null) as AiReview | null;
    if (reviewable) hasGuidelines = Boolean(await loadActiveGuidelines(supabase));
  }
  const aiReviewStale = aiReview ? aiReview.content_hash !== contentHash(post) : false;

  // Fonti: elenco della redazione (bloccate / da segnalare) e controllo dei link.
  const showSources = editable || (canReview(user) && post.status !== "draft");
  const sourceHits = post.status !== "publish" ? await listedSources(supabase, post) : [];
  const linkCheck = showSources ? await latestLinkCheck(supabase, post.id) : null;
  const linkStale = linkCheck ? linkCheck.content_hash !== contentHash(post) : false;
  const active = mine || aiDraft ? ("articoli" as const) : canReview(user) ? ("revisione" as const) : undefined;
  const backHref = mine || aiDraft ? "/articoli" : "/revisione";

  return (
    <AppShell
      user={user}
      active={active}
      title={post.title || "(senza titolo)"}
      description={
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <StatusBadge status={post.status} />
          <span>Autore: {author?.display_name ?? "—"}</span>
          {post.status === "publish" && <span>Pubblicato il {formatDate(post.published_at)}</span>}
        </span>
      }
      actions={
        <>
          <Link href={backHref} className={buttonClass("ghost")}>
            <ArrowLeft aria-hidden />
            {mine || aiDraft ? "I miei articoli" : "Da revisionare"}
          </Link>
          {post.status === "publish" && post.slug && (
            <>
              <Link href={paths.post(post.slug)} className={buttonClass("secondary")}>
                <Globe aria-hidden />
                Vedi sul sito
              </Link>
              <ShareButton
                url={absolute(paths.post(post.slug))}
                title={post.title}
                label
                className="border bg-card text-foreground"
              />
            </>
          )}
        </>
      }
    >
      <NoticeBox message={pick("message")} />
      <ErrorBox message={pick("error")} />

      {sourceHits.length > 0 && (
        <ListedSourcesAlert hits={sourceHits} mode={post.status === "draft" ? "author" : "reviewer"} />
      )}

      {aiDraft && (
        <Alert tone="info" title="Bozza della Redazione IA">
          Questa bozza non ha un autore con account: la puoi correggere tu. Quando hai finito, usa &quot;Manda in revisione&quot;.
        </Alert>
      )}

      {correction && (
        <Alert tone="error" title="Il revisore chiede queste correzioni:">
          {correction}
        </Alert>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-6">
          {editable && applied && <TransformNotes transform={applied} postId={post.id} mode="author" />}
          {editable && openMarks > 0 && (
            <Alert tone="warning" title={openMarks === 1 ? "C'è 1 punto da completare nel testo" : `Ci sono ${openMarks} punti da completare nel testo`}>
              Cerca le parentesi quadre come &quot;[da verificare: ...]&quot;, &quot;[manca un dato: ...]&quot; o &quot;[fonte da aggiungere: ...]&quot;. Sostituiscile con il dato o la fonte, oppure togli la frase. Finché ci sono, l&apos;articolo non può andare in revisione.
            </Alert>
          )}
          {editable ? (
            <>
              <form action={updateDraft}>
                <input type="hidden" name="id" value={post.id} />
                <Card className="p-5 sm:p-6">
                  <PostFields
                    title={post.title}
                    excerpt={post.excerpt}
                    content={post.content}
                    transformAction={openTransform}
                    terms={
                      <TermPicker
                        categories={categories}
                        selectedCategoryIds={postTerms.categoryIds}
                        selectedTags={postTerms.tags}
                      />
                    }
                  />
                </Card>
                <div className="mt-6">
                  <AiReport check={aiCheck} mode="author" stale={aiStale} />
                </div>
                <div className="mt-6">
                  <SourceCheck
                    postId={post.id}
                    hits={sourceHits}
                    check={linkCheck}
                    stale={linkStale}
                    mode="author"
                    canRun
                  />
                </div>
                <div className="sticky bottom-0 z-10 -mx-4 mt-4 flex flex-wrap items-center justify-end gap-3 border-t bg-background/90 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border">
                  <FormPending text="Un momento… se c'è il controllo automatico può volerci fino a un minuto." />
                  <button className={buttonClass("secondary")}>
                    <Save aria-hidden />
                    Salva bozza
                  </button>
                  <button formAction={submitForReview} className={buttonClass("primary")}>
                    <Send aria-hidden />
                    Manda in revisione
                  </button>
                </div>
              </form>

              <Card className="border-red-200 dark:border-red-900/60">
                <form
                  action={deleteDraft}
                  className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <input type="hidden" name="id" value={post.id} />
                  <div>
                    <p className="text-sm font-medium">Elimina bozza</p>
                    <label className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
                      <input type="checkbox" name="confirm" required className="size-4 accent-[var(--destructive)]" />
                      Sì, voglio eliminare questa bozza
                    </label>
                  </div>
                  <button className={buttonClass("danger", "sm")}>
                    <Trash2 aria-hidden />
                    Elimina bozza
                  </button>
                </form>
              </Card>
            </>
          ) : (
            <>
              {post.status === "pending" && mine && (
                <Alert tone="warning">
                  L&apos;articolo è in revisione. Non puoi modificarlo finché un revisore non risponde.
                </Alert>
              )}
              <Card className="p-6 sm:p-10">
                <article className="mx-auto flex max-w-[68ch] flex-col gap-5">
                  {post.excerpt && (
                    <p className="border-l-2 border-brand pl-4 text-lg italic leading-relaxed text-muted-foreground">
                      {post.excerpt}
                    </p>
                  )}
                  <div className="font-serif text-[17px] leading-8">
                    {post.content ? <SimpleMarkdown text={post.content} variant="article" /> : "(testo vuoto)"}
                  </div>
                </article>
              </Card>
            </>
          )}

          {post.status === "pending" && canReview(user) && mine && !isAdmin(user) && (
            <Alert tone="info">Questo è un tuo articolo: deve approvarlo un altro revisore.</Alert>
          )}

          {daily && <DailyArticleBox info={daily} />}

          {canReview(user) && !mine && post.status !== "draft" && applied && (
            <TransformNotes transform={applied} postId={post.id} mode="reviewer" />
          )}

          {canReview(user) && !mine && post.status !== "draft" && (
            <AiReport check={aiCheck} mode="reviewer" stale={false} />
          )}

          {canReview(user) && (!mine || isAdmin(user)) && post.status !== "draft" && (
            <SourceCheck
              postId={post.id}
              hits={sourceHits}
              check={linkCheck}
              stale={linkStale}
              mode="reviewer"
              canRun={reviewable}
            />
          )}

          {(reviewable || (aiReview && canReview(user) && !mine)) && (
            <AiReviewReport
              postId={post.id}
              review={aiReview}
              stale={aiReviewStale}
              canRun={reviewable}
              hasGuidelines={hasGuidelines}
            />
          )}

          {!editable && (
            <Card>
              <CardHeader
                title="Categorie e tag"
                description={
                  reviewable
                    ? "Controlla o cambia dove comparirà l'articolo sul sito."
                    : "Dove compare l'articolo sul sito."
                }
              />
              {reviewable ? (
                <form action={updateTerms} className="flex flex-col gap-4 p-5">
                  <input type="hidden" name="id" value={post.id} />
                  <TermPicker
                    categories={categories}
                    selectedCategoryIds={postTerms.categoryIds}
                    selectedTags={postTerms.tags}
                  />
                  <div>
                    <button className={buttonClass("secondary")}>
                      <Save aria-hidden />
                      Salva categorie e tag
                    </button>
                  </div>
                </form>
              ) : (
                <p className="px-5 py-4 text-sm">
                  {postTerms.categoryIds.length + postTerms.tags.length === 0 ? (
                    <span className="text-muted-foreground">Nessuna categoria o tag.</span>
                  ) : (
                    <>
                      {categories
                        .filter((c) => postTerms.categoryIds.includes(c.id))
                        .map((c) => c.name)
                        .join(", ") || "Nessuna categoria"}
                      {postTerms.tags.length > 0 && <span className="text-muted-foreground"> · tag: {postTerms.tags.join(", ")}</span>}
                    </>
                  )}
                </p>
              )}
            </Card>
          )}

          {reviewable && (
            <Card className="ring-2 ring-brand/20">
              <CardHeader
                icon={<CheckCircle2 />}
                title="La tua revisione"
                description="Approva per pubblicare, oppure rimanda all'autore spiegando cosa correggere."
              />
              <form action={approve} className="flex flex-col gap-4 p-5">
                <input type="hidden" name="id" value={post.id} />
                <Field label="Nota per l'autore (obbligatoria se rimandi l'articolo)">
                  <Textarea name="note" rows={4} placeholder="Es. accorcia l'attacco e verifica la data nel secondo paragrafo." />
                </Field>
                <div className="flex flex-wrap gap-3">
                  <button className={buttonClass("primary")}>
                    <CheckCircle2 aria-hidden />
                    Approva e pubblica
                  </button>
                  <button formAction={sendBack} className={buttonClass("secondary")}>
                    <Undo2 aria-hidden />
                    Rimanda all&apos;autore
                  </button>
                </div>
              </form>
            </Card>
          )}
        </div>

        <aside className="flex flex-col gap-6 lg:sticky lg:top-10">
          <Card>
            <CardHeader icon={<History />} title="Storico" />
            {!reviews?.length ? (
              <p className="px-5 py-4 text-sm text-muted-foreground">
                Ancora nessun passaggio di revisione.
              </p>
            ) : (
              <ol className="flex flex-col px-5 py-4">
                {reviews.map((r, i) => {
                  const actor = Array.isArray(r.actor) ? r.actor[0] : r.actor;
                  const a = ACTIONS[r.action];
                  const Icon = a?.icon ?? History;
                  return (
                    <li key={r.id} className="relative flex gap-3 pb-5 last:pb-0">
                      {i < reviews.length - 1 && (
                        <span aria-hidden className="absolute top-8 bottom-0 left-[13px] w-px bg-border" />
                      )}
                      <span
                        className={cn(
                          "relative flex size-7 shrink-0 items-center justify-center rounded-full",
                          a?.tone ?? "bg-muted text-muted-foreground",
                        )}
                      >
                        <Icon className="size-3.5" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1 text-sm">
                        <p className="font-medium leading-snug">{a?.label ?? r.action}</p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Avatar name={actor?.display_name} className="size-4 text-[8px]" />
                          {actor?.display_name ?? "—"} · {formatDate(r.created_at)}
                        </p>
                        {r.note && (
                          <p className="mt-2 rounded-md border bg-muted/60 px-3 py-2 whitespace-pre-wrap text-foreground">
                            “{r.note}”
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        </aside>
      </div>
    </AppShell>
  );
}
