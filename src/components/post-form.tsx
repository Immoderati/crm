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
    <>
      <label className="flex flex-col gap-1 text-sm">
        Titolo
        <input name="title" defaultValue={title} className="rounded-md border px-3 py-2 text-base" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Sommario (facoltativo)
        <textarea name="excerpt" defaultValue={excerpt} rows={2} className="rounded-md border px-3 py-2" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Testo
        <textarea name="content" defaultValue={content} rows={18} className="rounded-md border px-3 py-2 font-serif text-base" />
      </label>
    </>
  );
}
