import Link from "next/link";
import { ArrowRight, BookUser, ClipboardCheck, FileText } from "lucide-react";
import { Logo } from "@/components/logo";
import { buttonClass } from "@/components/ui";
import { AuthLayout } from "@/components/auth-layout";

const FEATURES = [
  { icon: <FileText />, text: "Scrivi i tuoi articoli e mandali in revisione" },
  { icon: <ClipboardCheck />, text: "I revisori approvano o chiedono correzioni" },
  { icon: <BookUser />, text: "Una rubrica di contatti condivisa" },
];

export default function Home() {
  return (
    <AuthLayout>
      <div className="rounded-2xl border bg-card/95 p-6 shadow-xl shadow-black/5 backdrop-blur sm:p-8">
        <Logo />
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">Immoderati CRM</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Articoli, revisione e contatti della redazione.
        </p>
        <ul className="mt-6 flex flex-col gap-3 text-sm">
          {FEATURES.map((f) => (
            <li key={f.text} className="flex items-center gap-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-muted text-brand [&_svg]:size-4">
                {f.icon}
              </span>
              {f.text}
            </li>
          ))}
        </ul>
        <div className="mt-8 flex flex-col gap-2">
          <Link href="/articoli" className={buttonClass("primary", "md", "w-full")}>
            Vai ai tuoi articoli
            <ArrowRight aria-hidden />
          </Link>
          <Link href="/login" className={buttonClass("secondary", "md", "w-full")}>
            Accedi
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
