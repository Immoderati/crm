import Link from "next/link";
import { PenLine, Rss, Search } from "lucide-react";
import { Logo } from "@/components/logo";
import { getTopCategories } from "@/lib/public/data";
import { SITE_NAME, SITE_TAGLINE, paths } from "@/lib/public/site";

const focus = "outline-none focus-visible:ring-[3px] focus-visible:ring-ring";

async function CategoryNav() {
  const categories = await getTopCategories();
  if (!categories.length) return null;
  return (
    <nav aria-label="Categorie" className="border-t">
      <ul className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 py-2 [scrollbar-width:none] sm:px-6">
        {categories.map((c) => (
          <li key={c.slug} className="shrink-0">
            <Link
              href={paths.category(c.slug)}
              className={`block rounded-full px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground ${focus}`}
            >
              {c.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link href="/" aria-label={`${SITE_NAME}, pagina iniziale`} className={`rounded-md ${focus}`}>
          <span className="flex items-center gap-2.5">
            <Logo compact />
            <span className="text-lg font-semibold tracking-tight">{SITE_NAME}</span>
          </span>
        </Link>
        <div className="flex items-center gap-1">
          <Link
            href={paths.search()}
            className={`flex h-9 items-center gap-2 rounded-full border bg-card px-3 text-sm text-muted-foreground transition-colors hover:text-foreground ${focus}`}
          >
            <Search className="size-4" aria-hidden />
            <span className="hidden sm:inline">Cerca articoli</span>
            <span className="sr-only sm:hidden">Cerca</span>
          </Link>
        </div>
      </div>
      <CategoryNav />
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t bg-sidebar">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pt-10 pb-6 sm:flex-row sm:items-start sm:justify-between sm:px-6">
        <div className="max-w-sm">
          <span className="flex items-center gap-2.5">
            <Logo compact />
            <span className="text-lg font-semibold tracking-tight">{SITE_NAME}</span>
          </span>
          <p className="mt-3 text-sm text-muted-foreground">{SITE_TAGLINE}</p>
        </div>
        <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <li>
            <Link href={paths.search()} className={`flex items-center gap-1.5 rounded text-muted-foreground hover:text-foreground ${focus}`}>
              <Search className="size-4" aria-hidden /> Cerca
            </Link>
          </li>
          <li>
            <a href="/feed" className={`flex items-center gap-1.5 rounded text-muted-foreground hover:text-foreground ${focus}`}>
              <Rss className="size-4" aria-hidden /> Feed RSS
            </a>
          </li>
          <li>
            <Link href="/articoli" className={`flex items-center gap-1.5 rounded text-muted-foreground hover:text-foreground ${focus}`}>
              <PenLine className="size-4" aria-hidden /> Area redazione
            </Link>
          </li>
        </ul>
      </div>
      {/* Anno fisso: con cacheComponents un `new Date()` qui bloccherebbe il prerender. */}
      <p className="mx-auto max-w-6xl px-4 pb-28 text-xs text-muted-foreground sm:px-6 md:pb-10">
        © 2026{" "}
        <a href="https://github.com/saugion" rel="author" className={`rounded underline underline-offset-2 hover:text-foreground ${focus}`}>
          saugion
        </a>
      </p>
    </footer>
  );
}

export function Pagination({ page, total, pageSize, hrefFor }: { page: number; total: number; pageSize: number; hrefFor: (p: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const link = `inline-flex h-10 items-center rounded-full border bg-card px-4 text-sm font-medium hover:bg-accent ${focus}`;
  return (
    <nav aria-label="Pagine" className="mt-10 flex items-center justify-between gap-3">
      {page > 1 ? <Link href={hrefFor(page - 1)} className={link} rel="prev">← Più recenti</Link> : <span />}
      <span className="text-sm text-muted-foreground">Pagina {page} di {pages}</span>
      {page < pages ? <Link href={hrefFor(page + 1)} className={link} rel="next">Meno recenti →</Link> : <span />}
    </nav>
  );
}
