import type { ReactNode } from "react";
import { PAGE_SIZE, type PostPage } from "@/lib/public/data";
import { CompactItem, EmptyState, LeadStory, PostGrid, SectionTitle } from "./post-card";
import { Pagination } from "./site-chrome";

export function pageFrom(sp: Record<string, string | string[] | undefined>) {
  const raw = typeof sp.pagina === "string" ? Number(sp.pagina) : 1;
  return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1;
}

export function ListingHeader({ eyebrow, title, children }: { eyebrow?: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-10 flex flex-col gap-2 border-b pb-6">
      {eyebrow && <p className="text-xs font-bold tracking-[0.14em] text-brand uppercase">{eyebrow}</p>}
      <h1 className="font-display text-4xl font-semibold tracking-[-0.02em] text-balance sm:text-5xl">{title}</h1>
      {children && <div className="max-w-2xl text-muted-foreground">{children}</div>}
    </div>
  );
}

export function Listing({
  data,
  page,
  basePath,
  empty,
  lead = false,
}: {
  data: PostPage;
  page: number;
  basePath: string;
  empty: ReactNode;
  lead?: boolean;
}) {
  if (!data.posts.length) return <>{empty}</>;
  const join = basePath.includes("?") ? "&" : "?";
  return (
    <>
      {lead && page === 1 ? <FrontPage posts={data.posts} /> : <PostGrid posts={data.posts} />}
      <Pagination
        page={page}
        total={data.total}
        pageSize={PAGE_SIZE}
        hrefFor={(p) => (p === 1 ? basePath : `${basePath}${join}pagina=${p}`)}
      />
    </>
  );
}

export function NothingYet() {
  return (
    <EmptyState title="Ancora nessun articolo pubblicato">
      Appena un revisore approva il primo articolo, lo trovi qui.
    </EmptyState>
  );
}

// Prima pagina della home: apertura grande, accanto le altre notizie numerate,
// sotto la griglia con il resto.
function FrontPage({ posts }: { posts: PostPage["posts"] }) {
  const [first, ...others] = posts;
  const side = others.slice(0, 4);
  const rest = others.slice(4);
  return (
    <>
      <section aria-label="In apertura" className="grid gap-10 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <LeadStory post={first} />
        {side.length > 0 && (
          <div className="border-t-2 border-foreground pt-5 lg:border-t-0 lg:border-l lg:border-border lg:pt-0 lg:pl-10">
            <h2 className="mb-4 text-xs font-bold tracking-[0.14em] uppercase">Le altre notizie</h2>
            <div>
              {side.map((p, i) => (
                <CompactItem key={p.id} post={p} index={i + 1} />
              ))}
            </div>
          </div>
        )}
      </section>
      {rest.length > 0 && (
        <section aria-labelledby="altri-articoli" className="mt-16">
          <SectionTitle id="altri-articoli">Altri articoli</SectionTitle>
          <PostGrid posts={rest} headingLevel={3} />
        </section>
      )}
    </>
  );
}
