import { DictationField } from "@/components/dictation";
import { Field, Input, Textarea } from "@/components/ui";
import { mistralConfigured } from "@/lib/ai/mistral";

// Campi di un articolo (titolo, sommario, testo). Si usa solo dalle pagine
// (lato server): il pulsante "Detta" è attivo solo se c'è la chiave Mistral. Il testo è semplice:
// le righe vuote separano i paragrafi, come nell'editor classico di WordPress.
export function PostFields({
  title = "",
  excerpt = "",
  content = "",
}: {
  title?: string;
  excerpt?: string;
  content?: string;
}) {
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
        enabled={mistralConfigured()}
        rows={18}
        className="min-h-80 font-serif text-[17px] leading-8 md:text-[17px]"
      />
    </div>
  );
}
