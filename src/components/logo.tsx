import { cn } from "@/lib/utils";

// Marchio della piattaforma: quadrato rosso con la "I" e il nome.
export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <span
        aria-hidden
        className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand font-serif text-lg font-bold text-brand-foreground shadow-sm"
      >
        I
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="text-[15px] font-semibold tracking-tight">Immoderati</span>
          <span className="mt-1 text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            Redazione
          </span>
        </span>
      )}
    </span>
  );
}
