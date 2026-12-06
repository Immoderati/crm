import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-6 p-8">
      <h1 className="text-3xl font-semibold">Immoderati CRM</h1>
      <p className="text-neutral-600 dark:text-neutral-400">
        Articoli, revisione e contatti della redazione.
      </p>
      <div className="flex gap-3">
        <Link
          href="/articoli"
          className="rounded-md bg-neutral-900 px-4 py-2 text-white dark:bg-white dark:text-neutral-900"
        >
          Vai ai tuoi articoli
        </Link>
        <Link href="/login" className="rounded-md border px-4 py-2">
          Accedi
        </Link>
      </div>
    </main>
  );
}
