"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { Input } from "@/components/ui";
import { cn } from "@/lib/utils";

const MAX_CATEGORIES = 3;
const MAX_TAGS = 8;

type Suggestion = { name: string; slug: string };

// Categorie (caselle, solo quelle che esistono) e tag (esistenti con
// suggerimenti, oppure nuovi) di un articolo. Sta dentro il modulo
// dell'editor: invia i campi "categoria" (id) e "tag" (nome).
export function TermPicker({
  categories,
  selectedCategoryIds = [],
  selectedTags = [],
}: {
  categories: { id: number; name: string }[];
  selectedCategoryIds?: number[];
  selectedTags?: string[];
}) {
  const [cats, setCats] = useState<number[]>(selectedCategoryIds);
  const [tags, setTags] = useState<string[]>(selectedTags);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Suggestion[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    clearTimeout(timer.current);
    const q = query.trim();
    if (q.length < 2) return;
    const ctl = new AbortController();
    timer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/termini?q=${encodeURIComponent(q)}`, { signal: ctl.signal });
        if (res.ok) setFound(((await res.json()) as { tags: Suggestion[] }).tags);
      } catch {
        /* suggerimenti non disponibili: si può scrivere lo stesso */
      }
    }, 200);
    return () => {
      clearTimeout(timer.current);
      ctl.abort();
    };
  }, [query]);

  const has = (name: string) => tags.some((t) => t.toLowerCase() === name.toLowerCase());
  const add = (name: string) => {
    const n = name.replace(/^[#\s]+/, "").replace(/[,;]+/g, " ").replace(/\s+/g, " ").trim();
    if (n.length < 2 || n.length > 60 || has(n) || tags.length >= MAX_TAGS) return;
    setTags([...tags, n]);
    setQuery("");
    setFound([]);
  };
  const q = query.trim();
  const visible = q.length < 2 ? [] : found.filter((s) => !has(s.name));
  const exact = visible.some((s) => s.name.toLowerCase() === q.toLowerCase());

  return (
    <div className="flex flex-col gap-5">
      <input type="hidden" name="terms_present" value="1" />
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">
          Categorie <span className="font-normal text-muted-foreground">(da 1 a {MAX_CATEGORIES}, scegli tra quelle del sito)</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {categories.map((c) => {
            const on = cats.includes(c.id);
            const locked = !on && cats.length >= MAX_CATEGORIES;
            return (
              <label
                key={c.id}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1 text-sm transition-colors has-focus-visible:ring-[3px] has-focus-visible:ring-ring",
                  on ? "border-brand bg-brand/10 font-medium text-foreground" : "border-input bg-card text-muted-foreground hover:bg-accent",
                  locked && "cursor-not-allowed opacity-40 hover:bg-card",
                )}
              >
                <input
                  type="checkbox"
                  name="categoria"
                  value={c.id}
                  checked={on}
                  disabled={locked}
                  onChange={() => setCats(on ? cats.filter((x) => x !== c.id) : [...cats, c.id])}
                  className="sr-only"
                />
                {c.name}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-col gap-2">
        <label htmlFor="tag-input" className="text-sm font-medium">
          Tag <span className="font-normal text-muted-foreground">(fino a {MAX_TAGS}: un luogo, una persona, un tema)</span>
        </label>
        {tags.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {tags.map((t) => (
              <li key={t} className="flex items-center gap-1 rounded-full border bg-muted py-1 pr-1 pl-3 text-sm">
                <input type="hidden" name="tag" value={t} />
                {t}
                <button
                  type="button"
                  onClick={() => setTags(tags.filter((x) => x !== t))}
                  aria-label={`Togli il tag ${t}`}
                  className="flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-background hover:text-foreground"
                >
                  <X className="size-3" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <Input
          id="tag-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              if (q) add(q);
            }
          }}
          disabled={tags.length >= MAX_TAGS}
          autoComplete="off"
          placeholder={tags.length >= MAX_TAGS ? "Hai raggiunto il massimo" : "Scrivi e premi Invio. Es. Ucraina, Parlamento europeo"}
        />
        {q.length >= 2 && (visible.length > 0 || !exact) && (
          <ul className="flex flex-wrap gap-2" aria-label="Suggerimenti">
            {visible.map((s) => (
              <li key={s.slug}>
                <button
                  type="button"
                  onClick={() => add(s.name)}
                  className="rounded-full border border-input bg-card px-3 py-1 text-sm hover:bg-accent"
                >
                  {s.name}
                </button>
              </li>
            ))}
            {!exact && (
              <li>
                <button
                  type="button"
                  onClick={() => add(q)}
                  className="flex items-center gap-1 rounded-full border border-dashed border-input px-3 py-1 text-sm text-muted-foreground hover:bg-accent"
                >
                  <Plus className="size-3.5" aria-hidden />
                  Nuovo tag &quot;{q}&quot;
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  );
}
