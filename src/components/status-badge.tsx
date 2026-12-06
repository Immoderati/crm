import { STATUS_LABELS, STATUS_STYLES } from "@/lib/posts";

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[status] ?? "bg-neutral-100 text-neutral-800"}`}
    >
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}
