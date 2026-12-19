import type { ReactNode } from "react";
import { FileText } from "lucide-react";
import { DictationField } from "@/components/dictation";
import { Field, Input, Textarea, buttonClass } from "@/components/ui";
import { mistralConfigured } from "@/lib/ai/mistral";

// Campi di un articolo (titolo, sommario, testo). Si usa solo dalle pagine
// (lato server): il pulsante "Detta" è attivo solo se c'è la chiave Mistral. Il testo è semplice:
// le righe vuote separano i paragrafi, come nell'editor classico di WordPress.
export function PostFields({
  title = "",
  excerpt = "",
  content = "",
  transformAction,
  terms,
}: {
  title?: string;
  excerpt?: string;
  content?: string;
  // "Trasforma in articolo": salva e apre la pagina di conferma. Separato dal
  // primo filtro, che non riscrive mai il testo.
  transformAction?: (formData: FormData) => Promise<void>;
  // Selettore di categorie e tag (TermPicker), sotto il testo.
  terms?: ReactNode;
}) {
  const ai = mistralConfigured();
  return (
    <div className="flex flex-col gap-5">
      <Field label="Titolo">
        <Input
          name="title"
          defaultValue={title}
          placeholder="Un titolo chiaro e diretto"
          className="h-12 text-lg font-semibold md:text-lg"
        />
      </Field>
      <Field label="Sommario (facoltativo)" hint="Due righe che riassumono l'articolo.">
        <Textarea name="excerpt" defaultValue={excerpt} rows={2} />
      </Field>
      <DictationField
        name="content"
        defaultValue={content}
        enabled={ai}
        rows={18}
        extra={
          transformAction && ai ? (
            <button
              formAction={transformAction}
              className={buttonClass(
                "secondary",
                "sm",
                "border-indigo-300 bg-indigo-50 text-indigo-900 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-100 dark:hover:bg-indigo-950",
              )}
            >
              <FileText aria-hidden />
              Trasforma in articolo
            </button>
          ) : null
        }
        hint={
          transformAction && ai
            ? "Hai solo appunti o ragionamenti? \"Trasforma in articolo\" ne fa una prima bozza, e tu decidi se usarla."
            : null
        }
        className="min-h-80 font-serif text-[17px] leading-8 md:text-[17px]"
      />
      {terms}
    </div>
  );
}
