import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BookOpenCheck, Clock, ExternalLink } from "lucide-react";
import { SimpleMarkdown } from "@/components/simple-markdown";
import { PostCard } from "@/components/public/post-card";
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
} from "@/lib/public/site";
import { initials } from "@/lib/utils";

export async function generateMetadata({ params }: PageProps<"/a/[slug]">): Promise<Metadata> {
  const post = await getPostBySlug(cleanSlug((await params).slug));
  if (!post) return { title: "Articolo non trovato", robots: { index: false } };
  const url = paths.post(post.slug);
  return {
    title: post.title,
    description: post.summary,
    alternates: { canonical: url },
    authors: post.author ? [{ name: post.author.name, url: paths.author(post.author.slug) }] : undefined,
    openGraph: {
      type: "article",
      url,
      title: post.title,
      description: post.summary,
      siteName: SITE_NAME,
      locale: "it_IT",
      publishedTime: post.publishedAt ?? undefined,
      modifiedTime: post.modifiedAt ?? undefined,
      authors: post.author ? [post.author.name] : undefined,
      section: post.categories[0]?.name,
      tags: post.tags.map((t) => t.name),
    },
    twitter: { card: "summary_large_image", title: post.title, description: post.summary },
  };
}

function ArticleSkeleton() {
  return (
    <div className="mx-auto max-w-3xl animate-pulse px-4 pt-10 sm:px-6" aria-hidden>
      <div className="h-5 w-24 rounded-full bg-muted" />
      <div className="mt-5 h-10 w-full rounded bg-muted" />
      <div className="mt-3 h-10 w-2/3 rounded bg-muted" />
      <div className="mt-8 h-4 w-1/2 rounded bg-muted" />
      <div className="mt-10 flex flex-col gap-3">
        {Array.from({ length: 8 }, (_, i) => <div key={i} className="h-4 rounded bg-muted" />)}
      </div>
    </div>
  );
}

function Sources({ post }: { post: PublicPost }) {
  const sources = extractSources(post.content);
  return (
    <section aria-labelledby="fonti" className="mt-12 rounded-2xl border bg-card p-5 sm:p-6">
      <h2 id="fonti" className="flex items-center gap-2 text-lg font-semibold">
        <BookOpenCheck className="size-5 text-brand" aria-hidden />
        Fonti {sources.length > 0 && <span className="text-muted-foreground">({sources.length})</span>}
      </h2>
      {sources.length ? (
        <ol className="mt-4 flex flex-col gap-2.5">
          {sources.map((s, i) => (
            <li key={s.url} className="flex gap-3 text-sm">
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-brand/10 text-xs font-semibold text-brand">
                {i + 1}
              </span>
              <a
                href={s.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="group min-w-0 flex-1 rounded outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <span className="flex items-center gap-1.5 font-medium group-hover:underline">
                  {s.host}
                  <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden />
                  <span className="sr-only">(si apre in una nuova scheda)</span>
                </span>
                <span className="block truncate text-muted-foreground">{s.url}</span>
              </a>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">Questo articolo non contiene link a fonti esterne.</p>
      )}
    </section>
  );
}

async function Related({ post }: { post: PublicPost }) {
  const related = await getRelatedPosts(post);
  if (!related.length) return null;
  return (
    <section aria-labelledby="altri" className="mx-auto mt-16 max-w-6xl px-4 sm:px-6">
      <h2 id="altri" className="mb-6 text-2xl font-semibold tracking-tight">Leggi anche</h2>
      <div className="grid gap-5 sm:gap-6 md:grid-cols-2 lg:grid-cols-3">
        {related.map((p) => <PostCard key={p.id} post={p} headingLevel={3} />)}
      </div>
    </section>
  );
}

async function Article({ params }: { params: PageProps<"/a/[slug]">["params"] }) {
  const post = await getPostBySlug(cleanSlug((await params).slug));
  if (!post) notFound();

  const url = absolute(paths.post(post.slug));
  const share = { url, title: post.title, text: post.summary };
  const body = looksLikeHtml(post.content) ? htmlToPlain(post.content) : post.content;
  // "Aggiornato il ..." solo se la modifica è di un altro giorno.
  const updated =
    !!post.modifiedAt && !!post.publishedAt && formatPublicDate(post.modifiedAt) !== formatPublicDate(post.publishedAt);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: post.title,
    description: post.summary,
    datePublished: post.publishedAt ?? undefined,
    dateModified: post.modifiedAt ?? post.publishedAt ?? undefined,
    author: post.author ? [{ "@type": "Person", name: post.author.name, url: absolute(paths.author(post.author.slug)) }] : undefined,
    publisher: { "@type": "Organization", name: SITE_NAME, url: absolute("/") },
    mainEntityOfPage: url,
    image: post.cover ? [post.cover.url] : undefined,
    citation: extractSources(post.content).map((s) => s.url),
  };

  return (
    <>
      <article className="mx-auto max-w-3xl px-4 pt-8 pb-28 sm:px-6 sm:pt-12 md:pb-0">
        <header>
          {(post.categories.length > 0) && (
            <ul className="mb-4 flex flex-wrap gap-2" aria-label="Categorie">
              {post.categories.map((c) => (
                <li key={c.slug}>
                  <Link
                    href={paths.category(c.slug)}
                    className="rounded-full bg-brand/10 px-2.5 py-1 text-xs font-semibold text-brand outline-none hover:bg-brand/15 focus-visible:ring-[3px] focus-visible:ring-ring"
                  >
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <h1 className="text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-[44px]">{post.title}</h1>
          {post.excerpt.trim() && (
            <p className="mt-4 text-lg leading-relaxed text-muted-foreground sm:text-xl">{plainText(post.excerpt)}</p>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3 border-y py-4 text-sm">
            {post.author && (
              <Link
                href={paths.author(post.author.slug)}
                className="flex items-center gap-2.5 rounded-full font-medium outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring"
              >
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
              <span className="flex items-center gap-1"><Clock className="size-3.5" aria-hidden />{post.readingMinutes} min</span>
            </span>
          </div>
          <ShareBar {...share} className="mt-4" />
        </header>

        {post.cover && (
          <figure className="mt-8 overflow-hidden rounded-2xl border bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element -- immagini da domini esterni */}
            <img src={post.cover.url} alt={post.cover.alt} className="w-full object-cover" />
          </figure>
        )}

        <div className="mt-8 font-serif text-[18px] leading-8 sm:text-[19px] [&_a]:break-words">
          <SimpleMarkdown text={body} />
        </div>

        <Sources post={post} />

        {post.tags.length > 0 && (
          <ul className="mt-8 flex flex-wrap gap-2" aria-label="Tag">
            {post.tags.map((t) => (
              <li key={t.slug}>
                <Link
                  href={paths.tag(t.slug)}
                  className="rounded-full border px-3 py-1 text-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring"
                >
                  #{t.name}
                </Link>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-10 flex flex-col items-start gap-3 rounded-2xl bg-brand/[0.06] p-5 sm:p-6">
          <p className="font-semibold">Ti è stato utile? Condividilo con chi potrebbe interessare.</p>
          <ShareBar {...share} />
        </div>
      </article>

      <Suspense fallback={null}>
        <Related post={post} />
      </Suspense>

      <FloatingShare {...share} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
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
