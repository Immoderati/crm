// Mostra un testo semplice rendendo cliccabili i link (http/https).
// Serve al revisore per aprire le fonti aggiunte dall'autore.
// Con `sources` (sito pubblico) il link lungo diventa un'etichetta corta con il
// dominio e il numero della fonte, lo stesso dell'elenco "Fonti" in fondo.
export type SourceRefs = Map<string, { n: number; host: string }>;

export function Linkified({ text, sources }: { text: string; sources?: SourceRefs }) {
  const parts = text.split(/(https?:\/\/[^\s<>"()]+[^\s<>"().,;:!?»”’])/g);
  return (
    <>
      {parts.map((p, i) => {
        if (i % 2 === 0) return p;
        const ref = sources?.get(p);
        if (ref) {
          return (
            <a
              key={i}
              href={p}
              target="_blank"
              rel="noopener noreferrer nofollow"
              title={p}
              aria-label={`Fonte ${ref.n}: ${ref.host} (si apre in una nuova scheda)`}
              className="mx-0.5 inline-flex items-baseline gap-1 rounded-md bg-brand/[0.08] px-1.5 py-px font-sans text-[0.78em] font-medium whitespace-nowrap text-brand no-underline outline-none transition-colors hover:bg-brand/15 focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              {ref.host}
              <sup className="text-[0.8em] font-bold">{ref.n}</sup>
            </a>
          );
        }
        return (
          <a
            key={i}
            href={p}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="break-all text-brand underline underline-offset-2"
          >
            {p}
          </a>
        );
      })}
    </>
  );
}
