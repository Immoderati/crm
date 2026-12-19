import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, Save } from "lucide-react";
import {
  AppShell,
  ErrorBox,
  NotAllowed,
  PendingNotice,
  ShellFallback,
} from "@/components/app-shell";
import { PostFields } from "@/components/post-form";
import { TermPicker } from "@/components/term-picker";
import { Card, buttonClass } from "@/components/ui";
import { canWrite, getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadCategories } from "@/lib/terms/server";
import { createDraft, createDraftAndTransform } from "../actions";

export default function NuovoArticoloPage({ searchParams }: PageProps<"/articoli/nuovo">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Nuovo searchParams={searchParams} />
    </Suspense>
  );
}

async function Nuovo({ searchParams }: { searchParams: PageProps<"/articoli/nuovo">["searchParams"] }) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const error = typeof params.error === "string" ? params.error : undefined;
  const shell = { user, active: "articoli" as const, title: "Nuovo articolo" };

  if (user.role === "pending") return <AppShell {...shell}><PendingNotice /></AppShell>;
  if (!canWrite(user)) {
    return <AppShell {...shell}><NotAllowed text="Il tuo account non può scrivere articoli." /></AppShell>;
  }

  const categories = await loadCategories(await createClient());

  return (
    <AppShell
      {...shell}
      description={
        <>
          Scrivi con calma: diventa una bozza che solo tu e i revisori vedete. Prima di iniziare leggi la{" "}
          <Link href="/linea-editoriale" className="underline underline-offset-2 hover:text-foreground">
            linea editoriale
          </Link>
          .
        </>
      }
      actions={
        <Link href="/articoli" className={buttonClass("ghost")}>
          <ArrowLeft aria-hidden />
          I miei articoli
        </Link>
      }
    >
      <ErrorBox message={error} />
      <form action={createDraft}>
        <Card className="p-5 sm:p-6">
          <PostFields transformAction={createDraftAndTransform} terms={<TermPicker categories={categories} />} />
        </Card>
        <div className="sticky bottom-0 z-10 -mx-4 mt-4 flex justify-end gap-3 border-t bg-background/90 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border">
          <button className={buttonClass("primary")}>
            <Save aria-hidden />
            Salva bozza
          </button>
        </div>
      </form>
    </AppShell>
  );
}
