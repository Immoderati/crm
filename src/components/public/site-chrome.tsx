import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpenCheck, PenLine, Rss, Search, ShieldCheck, UserRoundCheck } from "lucide-react";
import { getTopCategories } from "@/lib/public/data";
import { SITE_NAME, SITE_TAGLINE, paths } from "@/lib/public/site";
import { NavLink } from "./nav-link";

// Testata e piè di pagina del sito pubblico. Struttura ispirata ai blocchi
// "Footer With Newsletter" e "Minimal Two-Column Footer" di 21st.dev, adattata
// ai colori e ai caratteri del progetto (niente newsletter: non esiste ancora).

const focus = "outline-none focus-visible:ring-[3px] focus-visible:ring-ring";

function Wordmark({ size = "md" }: { size?: "md" | "lg" }) {
  return (
    <span className="flex items-center gap-2.5">
      <span
        aria-hidden
        className="flex size-8 shrink-0 items-center justify-center rounded-md bg-brand font-display text-xl leading-none font-bold text-brand-foreground"
      >
        I
      </span>
      <span className={`font-display font-semibold tracking-tight ${size === "lg" ? "text-3xl" : "text-[26px] leading-none"}`}>
        {SITE_NAME}
      </span>
    </span>
  );
}

function SearchLink() {
  return (
    <Link
      href={paths.search()}
      className={`flex size-10 items-center justify-center gap-2 rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:h-9 sm:w-auto sm:border sm:bg-card sm:pr-4 sm:pl-3 ${focus}`}
    >
      <Search className="size-[18px] sm:size-4" aria-hidden />
      <span className="sr-only sm:not-sr-only sm:text-sm">Cerca</span>
    </Link>
  );
}

async function SectionLinks({ className }: { className?: string }) {
  const categories = await getTopCategories();
  return (
    <ul className={className}>
      <li className="h-full shrink-0">
        <NavLink href="/">Ultimi</NavLink>
      </li>
      {categories.map((c) => (
        <li key={c.slug} className="h-full shrink-0">
          <NavLink href={paths.category(c.slug)}>{c.name}</NavLink>
        </li>
      ))}
    </ul>
  );
}

export async function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
      <div aria-hidden className="h-[3px] bg-brand" />
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-4 sm:px-6">
        <Link href="/" aria-label={`${SITE_NAME}, pagina iniziale`} className={`shrink-0 rounded-md ${focus}`}>
          <Wordmark />
        </Link>
        <nav aria-label="Sezioni" className="hidden h-full min-w-0 flex-1 md:block">
          <SectionLinks className="flex h-full items-stretch gap-5 overflow-x-auto [scrollbar-width:none]" />
        </nav>
        <div className="ml-auto shrink-0 md:ml-0">
          <SearchLink />
        </div>
      </div>
      {/* Sul telefono le sezioni scorrono in orizzontale sotto il marchio. */}
      <nav aria-label="Sezioni" className="border-t md:hidden">
        <SectionLinks className="flex h-11 items-stretch gap-5 overflow-x-auto px-4 [mask-image:linear-gradient(to_right,black_85%,transparent)] [scrollbar-width:none]" />
      </nav>
    </header>
  );
}

export function SiteHeaderFallback() {
  return (
    <div className="border-b">
      <div className="h-[3px] bg-brand" />
      <div className="mx-auto flex h-16 max-w-6xl items-center px-4 sm:px-6">
        <Wordmark />
      </div>
      <div className="h-11 border-t md:hidden" />
    </div>
  );
}

const PROMISES = [
  { icon: BookOpenCheck, text: "Ogni articolo mostra le sue fonti, con i link agli originali." },
  { icon: UserRoundCheck, text: "Prima di uscire, ogni nuovo articolo passa da un revisore." },
  { icon: ShieldCheck, text: "Si legge senza account e senza registrazione." },
];

const footerLink = `inline-flex items-center gap-2 rounded text-sm text-muted-foreground transition-colors hover:text-foreground ${focus}`;

async function FooterSections() {
  const categories = await getTopCategories();
  if (!categories.length) return null;
  return (
    <div>
      <h2 className="text-xs font-semibold tracking-[0.14em] text-foreground uppercase">Sezioni</h2>
      <ul className="mt-4 flex flex-col gap-2.5">
        {categories.map((c) => (
          <li key={c.slug}>
            <Link href={paths.category(c.slug)} className={footerLink}>
              {c.name}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t bg-sidebar">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.6fr_1fr_1fr]">
        <div className="max-w-md">
          <Wordmark />
          <p className="mt-4 font-display text-xl leading-snug text-balance">{SITE_TAGLINE}</p>
          <ul className="mt-5 flex flex-col gap-2.5">
            {PROMISES.map(({ icon: Icon, text }) => (
              <li key={text} className="flex gap-2.5 text-sm text-muted-foreground">
                <Icon className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
                {text}
              </li>
            ))}
          </ul>
        </div>
        <Suspense fallback={null}>
          <FooterSections />
        </Suspense>
        <div>
          <h2 className="text-xs font-semibold tracking-[0.14em] text-foreground uppercase">Il sito</h2>
          <ul className="mt-4 flex flex-col gap-2.5">
            <li>
              <Link href={paths.search()} className={footerLink}>
                <Search className="size-4" aria-hidden /> Cerca
              </Link>
            </li>
            <li>
              <a href="/feed" className={footerLink}>
                <Rss className="size-4" aria-hidden /> Feed RSS
              </a>
            </li>
            <li>
              <Link href="/articoli" className={footerLink}>
                <PenLine className="size-4" aria-hidden /> Area redazione
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t">
        {/* Anno fisso: con cacheComponents un `new Date()` qui bloccherebbe il prerender. */}
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 pt-5 pb-28 text-xs text-muted-foreground sm:px-6 md:pb-5">
          <p>
            © 2026{" "}
            <a href="https://github.com/saugion" rel="author" className={`rounded underline underline-offset-2 hover:text-foreground ${focus}`}>
              saugion
            </a>
          </p>
          <p>Notizie verificabili, link dopo link.</p>
        </div>
      </div>
    </footer>
  );
}

export function Pagination({ page, total, pageSize, hrefFor }: { page: number; total: number; pageSize: number; hrefFor: (p: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const link = `inline-flex h-10 items-center gap-2 rounded-full border bg-card px-4 text-sm font-medium transition-colors hover:bg-accent ${focus}`;
  return (
    <nav aria-label="Pagine" className="mt-12 flex items-center justify-between gap-3 border-t pt-6">
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} className={link} rel="prev">
          <ArrowLeft className="size-4" aria-hidden /> Più recenti
        </Link>
      ) : (
        <span />
      )}
      <span className="text-sm text-muted-foreground tabular-nums">
        Pagina {page} di {pages}
      </span>
      {page < pages ? (
        <Link href={hrefFor(page + 1)} className={link} rel="next">
          Meno recenti <ArrowRight className="size-4" aria-hidden />
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
