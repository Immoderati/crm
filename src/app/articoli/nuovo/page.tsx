import { Suspense } from "react";
import { AppHeader, ErrorBox, NotAllowed, PendingNotice } from "@/components/app-header";
import { PostFields } from "@/components/post-form";
import { canWrite, getCurrentUser } from "@/lib/auth";
import { createDraft } from "../actions";

export default function NuovoArticoloPage({ searchParams }: PageProps<"/articoli/nuovo">) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 p-8">
      <Suspense fallback={<p>Caricamento…</p>}>
        <Nuovo searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Nuovo({ searchParams }: { searchParams: PageProps<"/articoli/nuovo">["searchParams"] }) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const error = typeof params.error === "string" ? params.error : undefined;
  const header = <AppHeader user={user} title="Nuovo articolo" />;

  if (user.role === "pending") return <>{header}<PendingNotice /></>;
  if (!canWrite(user)) return <>{header}<NotAllowed text="Il tuo account non può scrivere articoli." /></>;

  return (
    <>
      {header}
      <ErrorBox message={error} />
      <form action={createDraft} className="flex flex-col gap-4">
        <PostFields />
        <div>
          <button className="rounded-md bg-neutral-900 px-4 py-2 text-white dark:bg-white dark:text-neutral-900">
            Salva bozza
          </button>
        </div>
      </form>
    </>
  );
}
