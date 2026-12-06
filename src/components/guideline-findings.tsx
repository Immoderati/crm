import Link from "next/link";
import { Scale } from "lucide-react";
import { Pill } from "@/components/ui";
import { FIELD_LABELS, type AiGuidelineFinding } from "@/lib/ai/types";
import { cn } from "@/lib/utils";

const RED = "border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200";
const AMBER = "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200";

// Collegamento alla versione della linea editoriale usata da un controllo.
export function GuidelinesVersionLink({ id }: { id: number | null | undefined }) {
  if (!id) return null;
  return (
    <Link href={`/linea-editoriale?versione=${id}`} className="underline underline-offset-2 hover:text-foreground">
      linea editoriale, versione n. {id}
    </Link>
  );
}

// Elenco dei rilievi sulla linea editoriale: la regola citata, il pezzo di
// articolo e come sistemarlo. Usato nel primo filtro e nella revisione assistita.
export function GuidelineFindings({
  findings,
  title,
  intro,
  versionId,
}: {
  findings: AiGuidelineFinding[];
  title: string;
  intro?: string;
  versionId?: number | null;
}) {
  if (!findings.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Scale className="size-4" aria-hidden />
        {title} ({findings.length})
      </h3>
      {intro && <p className="text-sm text-muted-foreground">{intro}</p>}
      <ul className="flex flex-col gap-2">
        {findings.map((f) => (
          <li key={f.id} className="rounded-md border px-3 py-2.5 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Pill className={cn(f.gravita === "importante" ? RED : "")}>
                {f.gravita === "importante" ? "Importante" : "Consiglio"}
              </Pill>
              <span className="text-xs text-muted-foreground">
                {f.campo === "articolo" ? "Tutto l'articolo" : FIELD_LABELS[f.campo]}
              </span>
            </div>
            <blockquote className="mt-2 border-l-2 border-brand pl-3">
              <span className="text-xs font-medium text-muted-foreground">Regola: </span>
              <span className="italic">«{f.regola}»</span>
            </blockquote>
            {!f.regola_trovata && (
              <p className="mt-1">
                <Pill className={AMBER}>Regola non trovata parola per parola: controlla nel documento</Pill>
              </p>
            )}
            {f.frase && <p className="mt-2 font-serif italic">“{f.frase}”</p>}
            {f.spiegazione && <p className="mt-1 text-muted-foreground">{f.spiegazione}</p>}
            {f.proposta && (
              <p className="mt-1">
                <span className="font-medium">Come sistemare: </span>
                {f.proposta}
              </p>
            )}
          </li>
        ))}
      </ul>
      {versionId ? (
        <p className="text-xs text-muted-foreground">
          Regole prese da: <GuidelinesVersionLink id={versionId} />.
        </p>
      ) : null}
    </section>
  );
}
