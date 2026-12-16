import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Linkified, type SourceRefs } from "@/components/linkified";

// Mostra un testo scritto "alla Markdown" in modo semplice e sicuro (niente
// HTML): titoli con #, elenchi con - o 1., **grassetto**, citazioni con >,
// righe "---", immagini a riga propria ![didascalia](indirizzo), link cliccabili.
// Le immagini si mostrano solo se stanno nel nostro Storage (bucket "media").
const MEDIA_PREFIX = `${(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "")}/storage/v1/object/public/media/`;
function inline(text: string, sources?: SourceRefs): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <strong key={i}>{part.slice(2, -2)}</strong>
    ) : (
      <Linkified key={i} text={part} sources={sources} />
    ),
  );
}

type Block =
  | { kind: "h"; level: number; text: string }
  | { kind: "ul" | "ol"; items: string[] }
  | { kind: "p"; text: string }
  | { kind: "quote"; lines: string[] }
  | { kind: "hr" }
  | { kind: "img"; alt: string; src: string };

function parse(src: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: "p", text: para.join("\n") });
    para = [];
  };
  for (const line of src.replace(/\r\n?/g, "\n").split("\n")) {
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    const ul = line.match(/^\s*[-*•]\s+(.*)$/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    const quote = line.match(/^>\s?(.*)$/);
    const img = line.match(/^!\[([^\]]*)\]\((\S+)\)\s*$/);
    if (!line.trim()) {
      flush();
    } else if (/^-{3,}\s*$/.test(line)) {
      flush();
      blocks.push({ kind: "hr" });
    } else if (img) {
      flush();
      blocks.push({ kind: "img", alt: img[1], src: img[2] });
    } else if (quote) {
      flush();
      const last = blocks[blocks.length - 1];
      if (last && last.kind === "quote") last.lines.push(quote[1]);
      else blocks.push({ kind: "quote", lines: [quote[1]] });
    } else if (h) {
      flush();
      blocks.push({ kind: "h", level: h[1].length, text: h[2] });
    } else if (ul || ol) {
      flush();
      const kind = ul ? "ul" : "ol";
      const last = blocks[blocks.length - 1];
      const item = (ul ?? ol)![1];
      if (last && last.kind === kind) last.items.push(item);
      else blocks.push({ kind, items: [item] });
    } else {
      para.push(line);
    }
  }
  flush();
  return blocks;
}

// `variant="article"`: tipografia del sito pubblico (titoli più grandi, più
// aria). `sources`: link delle fonti mostrati come etichette numerate.
export function SimpleMarkdown({ text, sources, variant = "app" }: { text: string; sources?: SourceRefs; variant?: "app" | "article" }) {
  const article = variant === "article";
  return (
    <div className={article ? "flex flex-col gap-5" : "flex flex-col gap-3 leading-7"}>
      {parse(text).map((b, i) => {
        if (b.kind === "h") {
          const cls = article
            ? b.level <= 2 ? "mt-3 text-[1.3em] leading-tight font-semibold tracking-[-0.01em]" : "mt-2 text-[1.1em] leading-snug font-semibold"
            : b.level === 1 ? "text-xl font-semibold mt-2" : b.level === 2 ? "text-lg font-semibold mt-2" : "font-semibold mt-1";
          return <p key={i} role="heading" aria-level={Math.min(b.level + 1, 6)} className={cls}>{inline(b.text, sources)}</p>;
        }
        if (b.kind === "hr") return <hr key={i} className="border-border" />;
        if (b.kind === "img") {
          // Solo immagini del nostro Storage; le altre (siti esterni) restano come testo.
          if (!b.src.startsWith(MEDIA_PREFIX) || MEDIA_PREFIX.startsWith("/storage")) return b.alt ? <p key={i} className="text-sm text-muted-foreground">{b.alt}</p> : null;
          return (
            <figure key={i} className="flex flex-col gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- immagini copiate dal vecchio sito nel nostro Storage */}
              <img src={b.src} alt={b.alt} loading="lazy" className="h-auto max-w-full rounded-md" />
              {b.alt ? <figcaption className="text-sm text-muted-foreground">{b.alt}</figcaption> : null}
            </figure>
          );
        }
        if (b.kind === "quote") {
          return (
            <blockquote key={i} className="border-l-2 border-border pl-4 italic text-muted-foreground whitespace-pre-wrap">
              {inline(b.lines.join("\n"), sources)}
            </blockquote>
          );
        }
        if ("items" in b) {
          const List = b.kind === "ul" ? "ul" : "ol";
          return (
            <List key={i} className={cn(b.kind === "ul" ? "list-disc pl-6" : "list-decimal pl-6", article && "flex flex-col gap-2 marker:text-brand")}>
              {b.items.map((it, j) => <li key={j}>{inline(it, sources)}</li>)}
            </List>
          );
        }
        return <p key={i} className="whitespace-pre-wrap">{inline(b.text, sources)}</p>;
      })}
    </div>
  );
}
