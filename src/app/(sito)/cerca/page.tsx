import type { Metadata } from "next";
import { Suspense } from "react";
import { Search } from "lucide-react";
import { EmptyState, PostGridSkeleton } from "@/components/public/post-card";
import { Listing } from "@/components/public/listing";
import { pageFrom } from "@/components/public/listing";
import { searchPosts } from "@/lib/public/data";
import { paths } from "@/lib/public/site";

export const metadata: Metadata = {
  title: "Cerca",
  description: "Cerca tra gli articoli pubblicati",
  robots: { index: false, follow: true },
};

async function Results({ searchParams }: { searchParams: PageProps<"/cerca">["searchParams"] }) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const page = pageFrom(sp);
  return (
    <>
      <SearchForm q={q} />
      {q.length >= 2 ? (
        <Found q={q} page={page} />
      ) : (
        <p className="text-muted-foreground">Scrivi almeno due lettere e premi Invio.</p>
      )}
    </>
  );
}

async function Found({ q, page }: { q: string; page: number }) {
  const data = await searchPosts(q, page);
  return (
    <>
      <p className="mb-6 text-sm text-muted-foreground" role="status">
        {data.total === 1 ? "1 articolo trovato" : `${data.total} articoli trovati`} per «{q}»
      </p>
      <Listing
        data={data}
        page={page}
        basePath={paths.search(q)}
        empty={<EmptyState title="Nessun risultato">Prova con un&apos;altra parola o con meno parole.</EmptyState>}
      />
    </>
  );
}

function SearchForm({ q = "" }: { q?: string }) {
  return (
    <form action="/cerca" role="search" className="mb-8 flex gap-2">
      <label htmlFor="q" className="sr-only">Cerca negli articoli</label>
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="Cerca un argomento, un nome, una parola…"
          autoComplete="off"
          enterKeyHint="search"
          className="h-12 w-full rounded-full border border-input bg-card pr-4 pl-12 text-base shadow-xs outline-none placeholder:text-muted-foreground/70 focus-visible:border-brand focus-visible:ring-[3px] focus-visible:ring-ring"
        />
      </div>
      <button
        type="submit"
        className="h-12 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring"
      >
        Cerca
      </button>
    </form>
  );
}

export default function CercaPage({ searchParams }: PageProps<"/cerca">) {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 sm:pt-10">
      <h1 className="mb-6 font-display text-4xl font-semibold tracking-[-0.02em] sm:text-5xl">Cerca</h1>
      <Suspense fallback={<><SearchForm /><PostGridSkeleton count={3} /></>}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
