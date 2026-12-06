import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Iniziali per gli avatar: "Mario Rossi" -> "MR", "mario@x.it" -> "MA".
export function initials(value: string | null | undefined) {
  const v = (value ?? "").trim();
  if (!v) return "?";
  const words = v.split("@")[0].split(/[\s._-]+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return v.slice(0, 2).toUpperCase();
}
