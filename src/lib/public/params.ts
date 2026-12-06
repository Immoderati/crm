// Gli slug arrivano dall'URL: a volte ancora codificati (%C3%A8...).
export function cleanSlug(raw: string) {
  try {
    return decodeURIComponent(raw).trim().toLowerCase();
  } catch {
    return raw.trim().toLowerCase();
  }
}
