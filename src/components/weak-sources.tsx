import { FileWarning } from "lucide-react";
import { Pill } from "@/components/ui";
import { WEAK_KIND_LABELS } from "@/lib/ai/sources";
import { FIELD_LABELS, type AiWeakSource } from "@/lib/ai/types";

// Fonti deboli trovate dall'IA, ognuna con il motivo scritto.
// Usato nel primo filtro (autore) e nella revisione assistita (revisore).
export function WeakSources({ items, intro }: { items: AiWeakSource[]; intro: string }) {
  if (!items.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <FileWarning className="size-4" aria-hidden />
        Fonti deboli ({items.length})
      </h3>
      <p className="text-sm text-muted-foreground">{intro}</p>
      <ul className="flex flex-col gap-2">
        {items.map((w) => (
          <li key={w.id} className="rounded-md border px-3 py-2 text-sm">
            <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {FIELD_LABELS[w.campo]}
              {w.tipo && <Pill>{WEAK_KIND_LABELS[w.tipo]}</Pill>}
            </span>
            <p className="mt-1 font-serif italic">“{w.frase}”</p>
            {w.fonte && (
              <p className="mt-1 break-all">
                <span className="font-medium">Fonte citata: </span>
                {w.fonte}
              </p>
            )}
            {w.motivo && (
              <p className="mt-1">
                <span className="font-medium">Perché è debole: </span>
                {w.motivo}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
