import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Linkified, type SourceRefs } from "@/components/linkified";

// Mostra un testo scritto "alla Markdown" in modo semplice e sicuro (niente
// HTML): titoli con #, elenchi con - o 1., **grassetto**, link cliccabili.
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
  | { kind: "p"; text: string };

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
    if (!line.trim()) {
      flush();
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
