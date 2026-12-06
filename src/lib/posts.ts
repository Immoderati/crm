export type PostStatus = "draft" | "pending" | "publish";

// Stati WordPress mostrati in italiano.
export const STATUS_LABELS: Record<string, string> = {
  draft: "Bozza",
  pending: "In revisione",
  publish: "Pubblicato",
  private: "Privato",
  future: "Programmato",
  trash: "Cestino",
};

export const STATUS_STYLES: Record<string, { badge: string; dot: string }> = {
  draft: {
    badge: "border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-200",
    dot: "bg-zinc-400",
  },
  pending: {
    badge: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200",
    dot: "bg-amber-500",
  },
  publish: {
    badge: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200",
    dot: "bg-emerald-500",
  },
};

// Slug come WordPress (sanitize_title): minuscole, senza accenti, trattini.
export function slugify(title: string) {
  return title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 190);
}

export function formatDate(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("it-IT", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Rome",
  });
}
