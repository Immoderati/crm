import Link from "next/link";
import { signOut } from "@/app/login/actions";
import {
  ROLE_LABELS,
  canReview,
  canWrite,
  isAdmin,
  type CurrentUser,
} from "@/lib/auth";

// Intestazione comune a tutte le pagine di lavoro.
export function AppHeader({ user, title }: { user: CurrentUser; title: string }) {
  const links: { href: string; label: string }[] = [];
  if (canWrite(user)) links.push({ href: "/articoli", label: "I miei articoli" });
  if (canReview(user)) links.push({ href: "/revisione", label: "Da revisionare" });
  if (user.role !== "pending") links.push({ href: "/contatti", label: "Contatti" });
  if (isAdmin(user)) links.push({ href: "/utenti", label: "Utenti" });

  return (
    <header className="flex flex-col gap-3 border-b pb-4">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <nav className="flex flex-wrap gap-4">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="underline-offset-4 hover:underline">
              {l.label}
            </Link>
          ))}
        </nav>
        <form action={signOut} className="flex items-center gap-3">
          <span className="text-neutral-500">
            {user.displayName ?? user.email} · {ROLE_LABELS[user.role]}
          </span>
          <button className="rounded-md border px-3 py-1">Esci</button>
        </form>
      </div>
      <h1 className="text-2xl font-semibold">{title}</h1>
    </header>
  );
}

export function PendingNotice() {
  return (
    <p className="rounded-md bg-amber-50 p-4 text-amber-900">
      Il tuo account è in attesa di abilitazione da parte di un amministratore.
    </p>
  );
}

export function NotAllowed({ text }: { text: string }) {
  return <p className="rounded-md bg-neutral-100 p-4 text-neutral-800">{text}</p>;
}

export function ErrorBox({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">
      {message}
    </p>
  );
}

export function NoticeBox({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="rounded-md bg-green-50 p-3 text-sm text-green-800">{message}</p>;
}
