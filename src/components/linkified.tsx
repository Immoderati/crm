// Mostra un testo semplice rendendo cliccabili i link (http/https).
// Serve al revisore per aprire le fonti aggiunte dall'autore.
export function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"()]+[^\s<>"().,;:!?»”’])/g);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <a
            key={i}
            href={p}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="break-all text-brand underline underline-offset-2"
          >
            {p}
          </a>
        ) : (
          p
        ),
      )}
    </>
  );
}
