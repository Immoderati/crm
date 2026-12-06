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

export const STATUS_STYLES: Record<string, string> = {
  draft: "bg-neutral-100 text-neutral-800",
  pending: "bg-amber-100 text-amber-900",
  publish: "bg-green-100 text-green-900",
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
