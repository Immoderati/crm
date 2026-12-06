import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { paths } from "@/lib/public/site";

export const metadata: Metadata = { title: "Pagina non trovata", robots: { index: false } };

// 404 di tutto il sito (Next aggiunge anche "noindex").
export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <Logo compact />
      <h1 className="text-3xl font-semibold tracking-tight">Pagina non trovata</h1>
      <p className="max-w-md text-muted-foreground">
        Il link potrebbe essere vecchio o sbagliato. Prova a cercare l&apos;articolo o torna alla pagina iniziale.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link href={paths.home()} className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
          Vai agli ultimi articoli
        </Link>
        <Link href={paths.search()} className="rounded-full border px-5 py-2.5 text-sm font-semibold hover:bg-accent">
          Cerca
        </Link>
      </div>
    </main>
  );
}
