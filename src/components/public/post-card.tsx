import Link from "next/link";
import { Clock } from "lucide-react";
import type { PublicPostSummary } from "@/lib/public/data";
import { absolute, formatPublicDate, paths } from "@/lib/public/site";
import { cn, initials } from "@/lib/utils";
import { ShareButton } from "./share";

// Schede degli articoli, in stile giornale: filetto in alto, categoria in
// maiuscoletto rosso, titolo in serif. Struttura ispirata a "Blog Grid Section"
// e "Split Image Blog List" (apertura + elenco a lato) di 21st.dev.
// Tutta la scheda è cliccabile, ma il link vero è il titolo (un solo link per
// scheda per gli screen reader); categoria e "Condividi" restano sopra.

type Heading = 2 | 3;

function Cover({ post, eager, className }: { post: PublicPostSummary; eager?: boolean; className?: string }) {
  if (!post.cover) return null;
  return (
    <div className={cn("relative overflow-hidden rounded-lg bg-muted", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- immagini da domini esterni (archivio WordPress) */}
      <img
        src={post.cover.url}
        alt={post.cover.alt}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : "auto"}
        decoding="async"
        className="size-full object-cover transition-transform duration-500 motion-safe:group-hover:scale-[1.02]"
      />
    </div>
  );
}

export function Kicker({ post, className }: { post: PublicPostSummary; className?: string }) {
  const category = post.categories[0];
  if (!category) return null;
  return (
    <Link
      href={paths.category(category.slug)}
      className={cn(
        "relative z-10 w-fit rounded-sm text-[11px] font-bold tracking-[0.14em] text-brand uppercase outline-none hover:underline hover:underline-offset-4 focus-visible:ring-[3px] focus-visible:ring-ring",
        className,
      )}
    >
      {category.name}
    </Link>
  );
}

function TitleLink({ post }: { post: PublicPostSummary }) {
  return (
    <Link
      href={paths.post(post.slug)}
      className="rounded-sm outline-none after:absolute after:inset-0 after:content-[''] group-hover:underline group-hover:decoration-brand group-hover:decoration-2 group-hover:underline-offset-[5px] focus-visible:underline"
    >
      {post.title}
    </Link>
  );
}

export function PostMeta({ post, className, avatar = true }: { post: PublicPostSummary; className?: string; avatar?: boolean }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground", className)}>
      {post.author && (
        <span className="flex items-center gap-1.5 font-medium text-foreground/80">
          {avatar && (
            <span
              aria-hidden
              className="flex size-5 items-center justify-center rounded-full bg-foreground/[0.07] text-[9px] font-bold text-foreground/70"
            >
              {initials(post.author.name)}
            </span>
          )}
          {post.author.name}
        </span>
      )}
      {post.publishedAt && (
        <>
          {post.author && <span aria-hidden>·</span>}
          <time dateTime={post.publishedAt}>{formatPublicDate(post.publishedAt)}</time>
        </>
      )}
      <span aria-hidden>·</span>
      <span className="flex items-center gap-1">
        <Clock className="size-3" aria-hidden />
        {post.readingMinutes} min
      </span>
    </div>
  );
}

// Scheda della griglia.
export function PostCard({ post, headingLevel = 2 }: { post: PublicPostSummary; headingLevel?: Heading }) {
  const H = `h${headingLevel}` as "h2" | "h3";
  return (
    <article className="group relative flex flex-col gap-3 border-t-2 border-foreground pt-4 focus-within:ring-[3px] focus-within:ring-ring focus-within:ring-offset-4 focus-within:ring-offset-background">
      <Cover post={post} className="aspect-[16/9]" />
      <Kicker post={post} />
      <H className="font-display text-[22px] leading-[1.2] font-semibold tracking-[-0.01em] text-balance">
        <TitleLink post={post} />
      </H>
      {post.summary && <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">{post.summary}</p>}
      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
        <PostMeta post={post} />
        <ShareButton url={absolute(paths.post(post.slug))} title={post.title} text={post.summary} className="-mr-2" />
      </div>
    </article>
  );
}

// Articolo d'apertura della home: titolo grande, sommario, autore.
export function LeadStory({ post }: { post: PublicPostSummary }) {
  return (
    <article className="group relative flex flex-col gap-4 focus-within:ring-[3px] focus-within:ring-ring focus-within:ring-offset-4 focus-within:ring-offset-background">
      <Cover post={post} eager className="aspect-[16/9] rounded-xl" />
      <Kicker post={post} className="text-xs" />
      <h2 className="font-display text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-balance sm:text-5xl lg:text-[56px]">
        <TitleLink post={post} />
      </h2>
      {post.summary && (
        <p className="max-w-2xl font-display text-lg leading-relaxed text-muted-foreground sm:text-xl">{post.summary}</p>
      )}
      <div className="flex items-center justify-between gap-3 border-t pt-4">
        <PostMeta post={post} className="text-sm" />
        <ShareButton url={absolute(paths.post(post.slug))} title={post.title} text={post.summary} label />
      </div>
    </article>
  );
}

// Voce compatta dell'elenco accanto all'apertura, con numero d'ordine.
export function CompactItem({ post, index }: { post: PublicPostSummary; index: number }) {
  return (
    <article className="group relative flex gap-4 border-b py-4 first:pt-0 last:border-b-0 focus-within:ring-[3px] focus-within:ring-ring">
      <span aria-hidden className="w-6 shrink-0 font-display text-3xl leading-none font-semibold text-brand/80 tabular-nums">
        {index}
      </span>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Kicker post={post} />
        <h3 className="font-display text-lg leading-snug font-semibold text-balance">
          <TitleLink post={post} />
        </h3>
        <PostMeta post={post} avatar={false} />
      </div>
    </article>
  );
}

export function PostGrid({ posts, headingLevel = 2 }: { posts: PublicPostSummary[]; headingLevel?: Heading }) {
  return (
    <div className="grid gap-x-8 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
      {posts.map((p) => (
        <PostCard key={p.id} post={p} headingLevel={headingLevel} />
      ))}
    </div>
  );
}

export function SectionTitle({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <div className="mb-6 flex items-center gap-4">
      <h2 id={id} className="font-display text-2xl font-semibold tracking-tight sm:text-[28px]">
        {children}
      </h2>
      <span aria-hidden className="h-px flex-1 bg-border" />
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed px-6 py-16 text-center">
      <p className="font-display text-2xl font-semibold">{title}</p>
      {children && <div className="max-w-md text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}

export function PostGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-x-8 gap-y-10 md:grid-cols-2 lg:grid-cols-3" aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex flex-col gap-3 border-t-2 border-muted pt-4">
          <div className="h-3 w-20 animate-pulse rounded bg-muted" />
          <div className="h-6 w-4/5 animate-pulse rounded bg-muted" />
          <div className="h-4 w-full animate-pulse rounded bg-muted" />
          <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}
