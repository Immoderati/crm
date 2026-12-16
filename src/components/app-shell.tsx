import type { ReactNode } from "react";
import Link from "next/link";
import {
  Archive,
  ShieldAlert,
  BookUser,
  ClipboardCheck,
  FileText,
  Globe,
  Hourglass,
  Lock,
  LogOut,
  ScrollText,
  UserRound,
  Gauge,
  UsersRound,
} from "lucide-react";
import { signOut } from "@/app/login/actions";
import {
  ROLE_LABELS,
  canReview,
  canWrite,
  isAdmin,
  type CurrentUser,
} from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { MobileNav } from "./mobile-nav";
import { Toaster } from "./public/share";
import { Alert, Avatar, EmptyState } from "./ui";

export type NavKey = "articoli" | "archivio" | "revisione" | "linea" | "fonti" | "contatti" | "utenti" | "consumi" | "profilo" | "sito";

type NavItem = {
  key: NavKey;
  href: string;
  label: string;
  icon: ReactNode;
  badge?: number;
};

// Struttura comune a tutte le pagine di lavoro: menu laterale a sinistra
// (su telefono si apre con il pulsante "Menu") e contenuto a destra.
export async function AppShell({
  user,
  active,
  title,
  description,
  actions,
  children,
}: {
  user: CurrentUser;
  active?: NavKey;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  // Numero di articoli in attesa, mostrato accanto a "Da revisionare".
  let pendingCount = 0;
  if (canReview(user)) {
    const supabase = await createClient();
    const { count } = await supabase
      .from("posts")
      .select("id", { count: "exact", head: true })
      .eq("post_type", "post")
      .eq("status", "pending");
    pendingCount = count ?? 0;
  }

  const work: NavItem[] = [];
  if (canWrite(user)) {
    work.push({ key: "articoli", href: "/articoli", label: "I miei articoli", icon: <FileText /> });
  }
  if (canReview(user)) {
    work.push({
      key: "revisione",
      href: "/revisione",
      label: "Da revisionare",
      icon: <ClipboardCheck />,
      badge: pendingCount,
    });
  }
  if (canWrite(user)) {
    work.push({ key: "archivio", href: "/archivio", label: "Archivio", icon: <Archive /> });
    work.push({ key: "linea", href: "/linea-editoriale", label: "Linea editoriale", icon: <ScrollText /> });
    work.push({ key: "fonti", href: "/fonti", label: "Elenco fonti", icon: <ShieldAlert /> });
  }
  if (user.role !== "pending") {
    work.push({ key: "contatti", href: "/contatti", label: "Contatti", icon: <BookUser /> });
  }
  // Il sito pubblico (articoli pubblicati, per i lettori) è sulla pagina iniziale.
  work.push({ key: "sito", href: "/", label: "Sito pubblico", icon: <Globe /> });
  const admin: NavItem[] = isAdmin(user)
    ? [
        { key: "utenti", href: "/utenti", label: "Utenti", icon: <UsersRound /> },
        { key: "consumi", href: "/consumi-ia", label: "Consumi IA", icon: <Gauge /> },
      ]
    : [];

  const sidebar = (
    <SidebarContent user={user} active={active} work={work} admin={admin} />
  );

  return (
    <div className="flex min-h-dvh w-full">
      <a
        href="#contenuto"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Vai al contenuto
      </a>

      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 border-r bg-sidebar md:flex md:flex-col">
        {sidebar}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/85 px-4 backdrop-blur md:hidden">
          <Link href="/articoli" aria-label="Immoderati, area redazione">
            <Logo />
          </Link>
          <MobileNav>{sidebar}</MobileNav>
        </header>

        <main id="contenuto" className="flex-1 px-4 py-6 sm:px-6 md:px-10 md:py-10">
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0">
                <h1 className="text-2xl font-semibold tracking-tight text-balance break-words sm:text-[28px]">
                  {title}
                </h1>
                {description && (
                  <div className="mt-1.5 text-sm text-muted-foreground">{description}</div>
                )}
              </div>
              {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
            </div>
            {children}
          </div>
        </main>
      </div>
      <Toaster />
    </div>
  );
}

function SidebarContent({
  user,
  active,
  work,
  admin,
}: {
  user: CurrentUser;
  active?: NavKey;
  work: NavItem[];
  admin: NavItem[];
}) {
  const name = user.displayName ?? user.email;
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center px-5">
        <Link
          href="/articoli"
          className="rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          aria-label="Immoderati, area redazione"
        >
          <Logo />
        </Link>
      </div>

      <nav aria-label="Menu principale" className="flex-1 overflow-y-auto px-3 py-2">
        {work.length > 0 && <NavSection label="Lavoro" items={work} active={active} />}
        {admin.length > 0 && <NavSection label="Amministrazione" items={admin} active={active} />}
        {user.role === "pending" && (
          <p className="mx-2 mt-2 flex gap-2 rounded-md border border-dashed p-3 text-xs text-muted-foreground">
            <Hourglass className="size-4 shrink-0" aria-hidden />
            Le pagine compariranno qui quando il tuo account sarà abilitato.
          </p>
        )}
      </nav>

      <div className="border-t p-3">
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <Avatar name={name} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium leading-tight">{name}</p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {ROLE_LABELS[user.role]}
            </p>
          </div>
        </div>
        <Link
          href="/profilo"
          aria-current={active === "profilo" ? "page" : undefined}
          className={cn(
            "mt-1 flex h-9 w-full items-center gap-2.5 rounded-md px-3 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
            active === "profilo"
              ? "bg-card text-foreground shadow-xs ring-1 ring-border"
              : "text-muted-foreground hover:bg-accent hover:text-foreground",
          )}
        >
          <UserRound className="size-4" aria-hidden />
          Il mio profilo
        </Link>
        <form action={signOut}>
          <button className="flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-md px-3 text-sm font-medium text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring">
            <LogOut className="size-4" aria-hidden />
            Esci
          </button>
        </form>
      </div>
    </div>
  );
}

function NavSection({
  label,
  items,
  active,
}: {
  label: string;
  items: NavItem[];
  active?: NavKey;
}) {
  return (
    <div className="py-2">
      <p className="px-3 pb-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
        {label}
      </p>
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => {
          const isActive = item.key === active;
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "group flex h-9 items-center gap-2.5 rounded-md px-3 text-sm font-medium outline-none transition-colors",
                  "focus-visible:ring-[3px] focus-visible:ring-ring [&_svg]:size-[18px] [&_svg]:shrink-0",
                  isActive
                    ? "bg-card text-foreground shadow-xs ring-1 ring-border"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                <span className={cn(isActive ? "text-brand" : "text-muted-foreground group-hover:text-foreground")}>
                  {item.icon}
                </span>
                <span className="flex-1 truncate">{item.label}</span>
                {!!item.badge && (
                  <span
                    className="rounded-full bg-brand px-1.5 py-0.5 text-[11px] font-semibold leading-none text-brand-foreground tabular-nums"
                    aria-label={`${item.badge} in attesa`}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// Mostrato mentre la pagina carica.
export function ShellFallback() {
  return (
    <div className="flex min-h-dvh w-full" aria-busy="true">
      <div className="hidden w-64 shrink-0 border-r bg-sidebar md:block" />
      <div className="flex-1 px-4 py-6 md:px-10 md:py-10">
        <div className="mx-auto flex max-w-5xl flex-col gap-4">
          <p className="sr-only">Caricamento…</p>
          <div className="h-8 w-56 animate-pulse rounded-md bg-muted" />
          <div className="h-4 w-80 max-w-full animate-pulse rounded-md bg-muted" />
          <div className="mt-4 h-64 animate-pulse rounded-lg bg-muted" />
        </div>
      </div>
    </div>
  );
}

export function PendingNotice() {
  return (
    <Alert tone="warning" title="Il tuo account è in attesa di abilitazione da parte di un amministratore.">
      Quando l&apos;amministratore ti abilita, clicca &quot;Esci&quot; e rientra.
    </Alert>
  );
}

export function NotAllowed({ text }: { text: string }) {
  return <EmptyState icon={<Lock />} title={text} />;
}

export function ErrorBox({ message }: { message?: string }) {
  if (!message) return null;
  return <Alert tone="error">{message}</Alert>;
}

export function NoticeBox({ message }: { message?: string }) {
  if (!message) return null;
  return <Alert tone="success">{message}</Alert>;
}
