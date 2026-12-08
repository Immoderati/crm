import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowDown, BookOpenCheck, Clock, ExternalLink } from "lucide-react";
import { SimpleMarkdown } from "@/components/simple-markdown";
import type { SourceRefs } from "@/components/linkified";
import { PostGrid, SectionTitle } from "@/components/public/post-card";
import { FloatingShare, ShareBar } from "@/components/public/share";
import { getPostBySlug, getRelatedPosts, type PublicPost } from "@/lib/public/data";
import { cleanSlug } from "@/lib/public/params";
import {
  SITE_NAME,
  absolute,
  extractSources,
  formatPublicDate,
  htmlToPlain,
  looksLikeHtml,
  paths,
  plainText,
  type Source,
} from "@/lib/public/site";
import { initials } from "@/lib/utils";
import { JsonLd } from "@/components/public/json-ld";
import { articleCrumbs, breadcrumbJsonLd, descriptions, newsArticleJsonLd } from "@/lib/public/seo";

export async function generateMetadata({ params }: PageProps<"/a/[slug]">): Promise<Metadata> {
  const post = await getPostBySlug(cleanSlug((await params).slug));
  if (!post) return { title: "Articolo non trovato", robots: { index: false } };
  const url = paths.post(post.slug);
  const description = descriptions.article(post);
  return {
    title: post.title,
    description,
    alternates: { canonical: url },
    authors: post.author ? [{ name: post.author.name, url: paths.author(post.author.slug) }] : undefined,
    openGraph: {
      type: "article",
      url,
      title: post.title,
      description,
      siteName: SITE_NAME,
      locale: "it_IT",
      publishedTime: post.publishedAt ?? undefined,
      modifiedTime: post.modifiedAt ?? undefined,
      authors: post.author ? [post.author.name] : undefined,
      section: post.categories[0]?.name,
      tags: post.tags.map((t) => t.name),
    },
    twitter: { card: "summary_large_image", title: post.title, description },
  };
}

function ArticleSkeleton() {
  return (
    <div className="mx-auto max-w-6xl animate-pulse px-4 pt-8 sm:px-6 sm:pt-10" aria-hidden>
      <div className="max-w-3xl">
        <div className="h-3 w-24 rounded bg-muted" />
        <div className="mt-5 h-11 w-full rounded bg-muted" />
        <div className="mt-3 h-11 w-2/3 rounded bg-muted" />
        <div className="mt-8 h-4 w-1/2 rounded bg-muted" />
        <div className="mt-10 flex flex-col gap-3">
          {Array.from({ length: 8 }, (_, i) => <div key={i} className="h-4 rounded bg-muted" />)}
        </div>
      </div>
    </div>
  );
}

const focus = "outline-none focus-visible:ring-[3px] focus-visible:ring-ring";

function SourceNumber({ n, small }: { n: number; small?: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full bg-brand/10 font-bold text-brand tabular-nums ${small ? "size-[22px] text-[11px]" : "mt-0.5 size-[26px] text-xs"}`}
    >
      {n}
    </span>
  );
}

// Elenco completo delle fonti, in fondo all'articolo (ancora #fonti).
function Sources({ sources }: { sources: Source[] }) {
  return (
    <section id="fonti" aria-labelledby="fonti-titolo" className="mt-12 scroll-mt-28 rounded-2xl border bg-card p-5 sm:p-6">
      <h2 id="fonti-titolo" className="flex items-center gap-2 font-display text-2xl font-semibold">
        <BookOpenCheck className="size-5 text-brand" aria-hidden />
        Fonti {sources.length > 0 && <span className="font-normal text-muted-foreground">({sources.length})</span>}
      </h2>
      {sources.length ? (
        <>
          <p className="mt-1.5 text-sm text-muted-foreground">I documenti originali citati nell&apos;articolo. Si aprono in una nuova scheda.</p>
          <ol className="mt-4 flex flex-col">
            {sources.map((s, i) => (
              <li key={s.url} id={`fonte-${i + 1}`} className="flex scroll-mt-28 gap-3.5 border-t py-3 text-sm">
                <SourceNumber n={i + 1} />
                <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className={`group min-w-0 flex-1 rounded ${focus}`}>
                  <span className="flex items-center gap-1.5 text-[15px] font-semibold group-hover:underline">
                    {s.host}
                    <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden />
                    <span className="sr-only">(si apre in una nuova scheda)</span>
                  </span>
                  <span className="block truncate text-muted-foreground">{s.url}</span>
                </a>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">Questo articolo non contiene link a fonti esterne.</p>
      )}
    </section>
  );
}

// Colonna a lato (computer): fonti sempre visibili mentre si legge, autore.
function Aside({ post, sources }: { post: PublicPost; sources: Source[] }) {
  return (
    <aside aria-label="Fonti e autore" className="hidden lg:block">
      <div className="sticky top-28 flex flex-col gap-6">
        <div className="rounded-2xl border bg-card p-5">
          <h2 className="text-xs font-bold tracking-[0.14em] uppercase">Le fonti di questo articolo</h2>
          {sources.length ? (
            <>
              <ol className="mt-3.5 flex flex-col gap-2.5">
                {sources.map((s, i) => (
                  <li key={s.url} className="flex min-w-0 items-center gap-2.5 text-sm">
                    <SourceNumber n={i + 1} small />
                    <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className={`truncate rounded font-medium hover:underline ${focus}`}>
                      {s.host}
                      <span className="sr-only"> (si apre in una nuova scheda)</span>
                    </a>
                  </li>
                ))}
              </ol>
              <a href="#fonti" className={`mt-3.5 inline-flex items-center gap-1 rounded text-[13px] font-semibold text-brand hover:underline ${focus}`}>
                Vedi i link completi <ArrowDown className="size-3.5" aria-hidden />
              </a>
            </>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">Nessun link a fonti esterne.</p>
          )}
        </div>
        {post.author && (
          <div className="flex flex-col gap-2.5 border-t pt-5">
            <h2 className="text-xs font-bold tracking-[0.14em] uppercase">Scritto da</h2>
            <Link href={paths.author(post.author.slug)} className={`flex w-fit items-center gap-2.5 rounded-full font-semibold hover:underline ${focus}`}>
              <span aria-hidden className="flex size-9 items-center justify-center rounded-full bg-brand text-xs font-bold text-brand-foreground">
                {initials(post.author.name)}
              </span>
              {post.author.name}
            </Link>
            <p className="text-[13px] text-muted-foreground">Gli articoli passano da un revisore prima di uscire.</p>
          </div>
        )}
      </div>
    </aside>
  );
}

async function Related({ post }: { post: PublicPost }) {
  const related = await getRelatedPosts(post);
  if (!related.length) return null;
  return (
    <section aria-labelledby="altri" className="mx-auto mt-20 max-w-6xl px-4 sm:px-6">
      <SectionTitle id="altri">Leggi anche</SectionTitle>
      <PostGrid posts={related} headingLevel={3} />
    </section>
  );
}

async function Article({ params }: { params: PageProps<"/a/[slug]">["params"] }) {
  const post = await getPostBySlug(cleanSlug((await params).slug));
  if (!post) notFound();

  const url = absolute(paths.post(post.slug));
  const share = { url, title: post.title, text: post.summary };
  const body = looksLikeHtml(post.content) ? htmlToPlain(post.content) : post.content;
  const sources = extractSources(post.content);
  const refs: SourceRefs = new Map(sources.map((s, i) => [s.url, { n: i + 1, host: s.host }]));
  const category = post.categories[0];
  // "Aggiornato il ..." solo se la modifica è di un altro giorno.
  const updated =
    !!post.modifiedAt && !!post.publishedAt && formatPublicDate(post.modifiedAt) !== formatPublicDate(post.publishedAt);

  return (
    <>
      <div className="mx-auto max-w-6xl px-4 pt-6 pb-28 sm:px-6 sm:pt-8 md:pb-0">
        <nav aria-label="Percorso" className="text-[13px] text-muted-foreground">
          <ol className="flex flex-wrap items-center gap-2">
            <li><Link href="/" className={`rounded hover:text-foreground ${focus}`}>Home</Link></li>
            {category && (
              <>
                <li aria-hidden>›</li>
                <li><Link href={paths.category(category.slug)} className={`rounded hover:text-foreground ${focus}`}>{category.name}</Link></li>
              </>
            )}
          </ol>
        </nav>

        <div className="mt-6 grid gap-14 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <article className="min-w-0 max-w-3xl">
            <header>
              {post.categories.length > 0 && (
                <ul className="flex flex-wrap gap-x-4 gap-y-1" aria-label="Categorie">
                  {post.categories.map((c) => (
                    <li key={c.slug}>
                      <Link
                        href={paths.category(c.slug)}
                        className={`rounded-sm text-xs font-bold tracking-[0.14em] text-brand uppercase hover:underline hover:underline-offset-4 ${focus}`}
                      >
                        {c.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <h1 className="mt-3 font-display text-[34px] leading-[1.1] font-semibold tracking-[-0.02em] text-balance sm:text-5xl lg:text-[54px] lg:leading-[1.07]">
                {post.title}
              </h1>
              {post.excerpt.trim() && (
                <p className="mt-4 font-display text-[19px] leading-relaxed text-muted-foreground sm:text-[22px]">{plainText(post.excerpt)}</p>
              )}
              <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 border-y py-4 text-sm">
                {post.author && (
                  <Link href={paths.author(post.author.slug)} className={`flex items-center gap-2.5 rounded-full font-medium hover:underline ${focus}`}>
                    <span aria-hidden className="flex size-9 items-center justify-center rounded-full bg-brand text-xs font-bold text-brand-foreground">
                      {initials(post.author.name)}
                    </span>
                    {post.author.name}
                  </Link>
                )}
                <span className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
                  {post.publishedAt && <time dateTime={post.publishedAt}>{formatPublicDate(post.publishedAt)}</time>}
                  {updated && post.modifiedAt && (
                    <>
                      <span aria-hidden>·</span>
                      <span>Aggiornato il <time dateTime={post.modifiedAt}>{formatPublicDate(post.modifiedAt)}</time></span>
                    </>
                  )}
                  <span aria-hidden>·</span>
                  <span className="flex items-center gap-1"><Clock className="size-3.5" aria-hidden />{post.readingMinutes} min di lettura</span>
                </span>
                {sources.length > 0 && (
                  <a
                    href="#fonti"
                    className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[13px] font-semibold text-brand transition-colors hover:bg-accent sm:ml-auto ${focus}`}
                  >
                    {sources.length === 1 ? "1 fonte" : `${sources.length} fonti`}
                    <ArrowDown className="size-3.5" aria-hidden />
                  </a>
                )}
              </div>
              <ShareBar {...share} className="mt-4" />
            </header>

            {post.cover && (
              <figure className="mt-8 overflow-hidden rounded-xl bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element -- immagini da domini esterni */}
                <img
                  src={post.cover.url}
                  alt={post.cover.alt}
                  fetchPriority="high"
                  decoding="async"
                  className="aspect-[16/9] w-full object-cover"
                />
              </figure>
            )}

            <div className="mt-8 font-display text-[19px] leading-[1.65] sm:text-xl sm:leading-[1.7] [&_a]:break-words">
              <SimpleMarkdown text={body} sources={refs} variant="article" />
            </div>

            <Sources sources={sources} />

            {post.tags.length > 0 && (
              <ul className="mt-8 flex flex-wrap gap-2" aria-label="Tag">
                {post.tags.map((t) => (
                  <li key={t.slug}>
                    <Link
                      href={paths.tag(t.slug)}
                      className={`rounded-full border px-3 py-1 text-sm text-muted-foreground hover:bg-accent hover:text-foreground ${focus}`}
                    >
                      #{t.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-10 flex flex-col items-start gap-3.5 rounded-2xl border bg-sidebar p-5 sm:p-6">
              <p className="font-display text-xl font-semibold">Ti è stato utile? Condividilo con chi potrebbe interessare.</p>
              <ShareBar {...share} />
            </div>
          </article>

          <Aside post={post} sources={sources} />
        </div>
      </div>

      <Suspense fallback={null}>
        <Related post={post} />
      </Suspense>

      <FloatingShare {...share} sources={sources.length} />
      <JsonLd nodes={[newsArticleJsonLd(post), breadcrumbJsonLd(articleCrumbs(post))]} />
    </>
  );
}

export default function ArticoloPubblico({ params }: PageProps<"/a/[slug]">) {
  return (
    <Suspense fallback={<ArticleSkeleton />}>
      <Article params={params} />
    </Suspense>
  );
}
