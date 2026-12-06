import Link from "next/link";
import { Clock } from "lucide-react";
import type { PublicPostSummary } from "@/lib/public/data";
import { absolute, formatPublicDate, paths } from "@/lib/public/site";
import { cn, initials } from "@/lib/utils";
import { ShareButton } from "./share";

// Scheda articolo (griglia ispirata a "Blog Grid Section" di 21st.dev):
// copertina, categoria, titolo, sommario, autore, data, tempo di lettura e
// pulsante "Condividi" sempre visibile. Tutta la scheda è cliccabile, ma il
// link vero è il titolo (un solo link per scheda per gli screen reader).

function Cover({ post, featured }: { post: PublicPostSummary; featured?: boolean }) {
  if (post.cover) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- immagini da domini esterni (archivio WordPress)
      <img
        src={post.cover.url}
        alt={post.cover.alt}
        loading={featured ? "eager" : "lazy"}
        fetchPriority={featured ? "high" : "auto"}
        decoding="async"
        className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
      />
    );
  }
  // Senza copertina: una fascia con il colore del marchio e la categoria
  // (non ripete il titolo, che è già sotto).
  const label = post.categories[0]?.name ?? "Immoderati";
  return (
    <div
      aria-hidden
      className="relative flex size-full items-end overflow-hidden bg-[radial-gradient(120%_120%_at_0%_0%,color-mix(in_oklch,var(--brand)_30%,transparent),transparent_60%),linear-gradient(135deg,var(--muted),var(--accent))] p-5"
    >
      <span className="absolute -top-8 right-3 font-serif text-[10rem] leading-none font-bold text-brand/15 select-none">
        “
      </span>
      <span className={cn("relative font-serif font-semibold text-foreground/70 italic", featured ? "text-3xl" : "text-xl")}>
        {label}
      </span>
    </div>
  );
}

export function PostMeta({ post, className }: { post: PublicPostSummary; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground", className)}>
      {post.author && (
        <span className="flex items-center gap-1.5 font-medium text-foreground/80">
          <span
            aria-hidden
            className="flex size-5 items-center justify-center rounded-full bg-brand/15 text-[9px] font-bold text-brand"
          >
            {initials(post.author.name)}
          </span>
          {post.author.name}
        </span>
      )}
      {post.publishedAt && (
        <>
          <span aria-hidden>·</span>
          <time dateTime={post.publishedAt}>{formatPublicDate(post.publishedAt)}</time>
        </>
      )}
      <span aria-hidden>·</span>
      <span className="flex items-center gap-1">
        <Clock className="size-3" aria-hidden />
        {post.readingMinutes} min di lettura
      </span>
    </div>
  );
}

export function PostCard({ post, featured = false, headingLevel = 2 }: { post: PublicPostSummary; featured?: boolean; headingLevel?: 2 | 3 }) {
  const href = paths.post(post.slug);
  const H = `h${headingLevel}` as "h2" | "h3";
  const category = post.categories[0];
  return (
    <article
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-2xl border bg-card shadow-xs transition-shadow hover:shadow-lg hover:shadow-black/5 focus-within:ring-[3px] focus-within:ring-ring",
        featured && "md:col-span-2 lg:grid lg:grid-cols-[1.25fr_1fr] lg:col-span-3",
      )}
    >
      <div
        className={cn(
          "relative overflow-hidden bg-muted",
          post.cover ? "aspect-[16/9]" : "aspect-[3/1]",
          featured && "lg:aspect-auto lg:min-h-80",
        )}
      >
        <Cover post={post} featured={featured} />
      </div>
      <div className={cn("flex flex-1 flex-col gap-3 p-5", featured && "sm:p-7 lg:justify-center")}>
        {category && (
          <Link
            href={paths.category(category.slug)}
            className="relative z-10 w-fit rounded-full bg-brand/10 px-2.5 py-0.5 text-xs font-semibold text-brand outline-none hover:bg-brand/15 focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            {category.name}
          </Link>
        )}
        <H className={cn("font-semibold tracking-tight text-balance", featured ? "text-2xl sm:text-3xl" : "text-lg leading-snug")}>
          <Link
            href={href}
            className="outline-none after:absolute after:inset-0 after:content-[''] hover:underline hover:decoration-brand hover:decoration-2 hover:underline-offset-4"
          >
            {post.title}
          </Link>
        </H>
        {post.summary && (
          <p className={cn("text-sm leading-relaxed text-muted-foreground", featured ? "line-clamp-4 sm:text-base" : "line-clamp-3")}>
            {post.summary}
          </p>
        )}
        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          <PostMeta post={post} />
          <ShareButton url={absolute(href)} title={post.title} text={post.summary} className="-mr-2 -mb-1" />
        </div>
      </div>
    </article>
  );
}

export function PostGrid({ posts, featureFirst = false }: { posts: PublicPostSummary[]; featureFirst?: boolean }) {
  return (
    <div className="grid gap-5 sm:gap-6 md:grid-cols-2 lg:grid-cols-3">
      {posts.map((p, i) => (
        <PostCard key={p.id} post={p} featured={featureFirst && i === 0} />
      ))}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed px-6 py-16 text-center">
      <p className="text-lg font-semibold">{title}</p>
      {children && <div className="max-w-md text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}

export function PostGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-5 sm:gap-6 md:grid-cols-2 lg:grid-cols-3" aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-2xl border bg-card">
          <div className="aspect-[16/9] animate-pulse bg-muted" />
          <div className="flex flex-col gap-3 p-5">
            <div className="h-4 w-20 animate-pulse rounded-full bg-muted" />
            <div className="h-5 w-4/5 animate-pulse rounded bg-muted" />
            <div className="h-4 w-full animate-pulse rounded bg-muted" />
            <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}
