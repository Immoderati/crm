import { Field, Input, Textarea } from "@/components/ui";

// Campi di un articolo (titolo, sommario, testo). Il testo è semplice:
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
      <Field label="Testo" hint="Per un nuovo paragrafo lascia una riga vuota.">
        <Textarea
          name="content"
          defaultValue={content}
          rows={18}
          className="min-h-80 font-serif text-[17px] leading-8 md:text-[17px]"
        />
      </Field>
    </div>
  );
}
