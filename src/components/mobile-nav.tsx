"use client";

import { useRef, type ReactNode } from "react";
import { Menu, X } from "lucide-react";

// Menu laterale su telefono: un <dialog> nativo (tasto Esc, focus e sfondo
// scuro sono gestiti dal browser). Si chiude da solo quando scegli una voce.
export function MobileNav({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button
        type="button"
        onClick={() => ref.current?.showModal()}
        className="inline-flex h-9 items-center gap-2 rounded-md border border-input bg-card px-3 text-sm font-medium shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        aria-haspopup="dialog"
      >
        <Menu className="size-4" aria-hidden />
        Menu
      </button>
      <dialog
        ref={ref}
        aria-label="Menu"
        onClick={(e) => {
          const target = e.target as HTMLElement;
          // Clic sullo sfondo o su un collegamento: chiudi.
          if (target === ref.current || target.closest("a")) ref.current?.close();
        }}
        className="m-0 h-dvh max-h-dvh w-[min(20rem,85vw)] max-w-none border-r bg-sidebar p-0 text-foreground shadow-xl"
      >
        <div className="relative flex h-full flex-col">
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="absolute top-3.5 right-3 z-10 inline-flex size-9 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <X className="size-4" aria-hidden />
            <span className="sr-only">Chiudi menu</span>
          </button>
          {children}
        </div>
      </dialog>
    </>
  );
}
