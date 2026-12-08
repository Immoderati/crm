"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

// Voce del menu delle sezioni: segnata come pagina attuale (aria-current)
// quando l'indirizzo coincide, con una linea rossa sotto.
export function NavLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  const pathname = usePathname();
  const active = href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-full items-center rounded-sm px-1 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring",
        "after:absolute after:inset-x-1 after:bottom-0 after:h-0.5 after:rounded-full after:bg-brand after:opacity-0 after:transition-opacity",
        "aria-[current=page]:text-foreground aria-[current=page]:after:opacity-100",
        className,
      )}
    >
      {children}
    </Link>
  );
}
