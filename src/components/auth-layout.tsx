import type { ReactNode } from "react";

// Pagina di accesso centrata, con una leggera griglia di sfondo.
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="relative flex min-h-dvh flex-1 items-center justify-center overflow-hidden px-4 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 [background-image:linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] [background-size:44px_44px] opacity-60 [mask-image:radial-gradient(ellipse_at_center,black_10%,transparent_70%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute top-[-20%] left-1/2 h-[480px] w-[680px] -translate-x-1/2 rounded-full bg-brand/10 blur-3xl"
      />
      <div className="relative w-full max-w-sm">{children}</div>
    </main>
  );
}
