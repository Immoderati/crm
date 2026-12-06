import type { ReactNode } from "react";
import { PAGE_SIZE, type PostPage } from "@/lib/public/data";
import { EmptyState, PostGrid } from "./post-card";
import { Pagination } from "./site-chrome";

export function pageFrom(sp: Record<string, string | string[] | undefined>) {
  const raw = typeof sp.pagina === "string" ? Number(sp.pagina) : 1;
  return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1;
}

export function ListingHeader({ eyebrow, title, children }: { eyebrow?: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-2">
      {eyebrow && <p className="text-xs font-semibold tracking-[0.14em] text-brand uppercase">{eyebrow}</p>}
      <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{title}</h1>
      {children && <div className="max-w-2xl text-muted-foreground">{children}</div>}
    </div>
  );
}

export function Listing({
  data,
  page,
  basePath,
  empty,
  featureFirst = false,
}: {
  data: PostPage;
  page: number;
  basePath: string;
  empty: ReactNode;
  featureFirst?: boolean;
}) {
  if (!data.posts.length) return <>{empty}</>;
  const join = basePath.includes("?") ? "&" : "?";
  return (
    <>
      <PostGrid posts={data.posts} featureFirst={featureFirst && page === 1} />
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
