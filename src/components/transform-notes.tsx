import { FileText, Undo2 } from "lucide-react";
import { Card, CardHeader, buttonClass } from "@/components/ui";
import { formatDate } from "@/lib/posts";
import { revertTransform } from "@/app/articoli/actions";

export type AppliedTransform = {
  id: number;
  notes_title: string;
  notes_excerpt: string;
  notes_content: string;
  applied_at: string | null;
};

// Dopo "Usa questa bozza": gli appunti originali restano visibili.
// L'autore può rimetterli al posto del testo; il revisore li vede per
// confrontarli con l'articolo.
export function TransformNotes({
  transform,
  postId,
  mode,
}: {
  transform: AppliedTransform;
  postId: number;
  mode: "author" | "reviewer";
}) {
  return (
    <Card className="border-indigo-200 dark:border-indigo-900/60">
      <CardHeader
        icon={<FileText />}
        title={mode === "author" ? "Hai usato \"Trasforma in articolo\"" : "Articolo nato da appunti trasformati dall'IA"}
        description={
          mode === "author"
            ? "Il testo qui sopra è la bozza proposta dall'IA. I tuoi appunti originali sono salvati qui sotto: puoi rimetterli quando vuoi."
            : "L'autore ha chiesto all'IA di trasformare i suoi appunti in questa bozza. Qui sotto trovi gli appunti originali per confrontarli."
        }
      />
      <div className="flex flex-col gap-4 p-5">
        <details className="rounded-md border bg-muted/50 px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium">
            Appunti originali{transform.applied_at ? ` (salvati il ${formatDate(transform.applied_at)})` : ""}
          </summary>
          <div className="mt-3 flex flex-col gap-2 text-sm">
            {transform.notes_title && <p className="font-semibold">{transform.notes_title}</p>}
            {transform.notes_excerpt && <p className="italic text-muted-foreground">{transform.notes_excerpt}</p>}
            <p className="whitespace-pre-wrap font-serif text-[15px] leading-7 text-muted-foreground">
              {transform.notes_content}
            </p>
          </div>
        </details>
        {mode === "author" && (
          <form action={revertTransform} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <input type="hidden" name="id" value={postId} />
            <input type="hidden" name="transform_id" value={transform.id} />
            <p className="text-xs text-muted-foreground">
              Attenzione: le modifiche fatte al testo dopo aver usato la bozza si perdono.
            </p>
            <button className={buttonClass("secondary", "sm")}>
              <Undo2 aria-hidden />
              Rimetti gli appunti
            </button>
          </form>
        )}
      </div>
    </Card>
  );
}
