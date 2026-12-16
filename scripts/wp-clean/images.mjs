// Copia nello Storage di Supabase le immagini che stanno dentro il testo degli
// articoli puliti (righe `![didascalia](indirizzo)`). Stesse regole di sicurezza
// delle copertine (scripts/wp-import/write.mjs): il vecchio sito non è fidato.
import { createHash } from "node:crypto";
import { MAX_IMAGE_BYTES, isOldSiteUpload, sniffImage } from "../wp-import/parse.mjs";
import { ensureMediaBucket } from "../wp-import/write.mjs";
import { imageUrls, rewriteImageUrls } from "./convert.mjs";

/** Percorso nello Storage: dipende solo dall'indirizzo originale, quindi è ripetibile. */
export function inlineStoragePath(url, ext) {
  return `media/wp/inline/${createHash("sha256").update(url).digest("hex").slice(0, 16)}.${ext}`;
}

export function publicUrl(base, path) {
  return `${base.replace(/\/+$/, "")}/storage/v1/object/public/${path}`;
}

/**
 * Copia le immagini del vecchio sito citate dai testi e riscrive gli indirizzi.
 * `posts`: [{ id, content }]. Restituisce { updates: [{id, content}], copied, failed, external }.
 * Le immagini di altri siti non si copiano (restano com'è: il sito non le mostra).
 * `fetchImpl` è sostituibile nei test.
 */
export async function copyInlineImages(posts, { supabaseUrl, secretKey, fetchImpl = fetch, concurrency = 6, log = () => {} }) {
  const base = supabaseUrl.replace(/\/+$/, "");
  const auth = { Authorization: `Bearer ${secretKey}`, apikey: secretKey };
  await ensureMediaBucket(base, auth, fetchImpl);

  const wanted = new Set();
  let external = 0;
  for (const p of posts) {
    for (const u of imageUrls(p.content)) {
      if (isOldSiteUpload(u)) wanted.add(u);
      else if (!u.startsWith(`${base}/storage/`)) external++;
    }
  }
  const urls = [...wanted];
  const map = new Map();
  const failed = [];
  let next = 0;
  async function worker() {
    while (next < urls.length) {
      const url = urls[next++];
      try {
        const res = await fetchImpl(url, { redirect: "manual", signal: AbortSignal.timeout(30_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if (Number(res.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES) throw new Error("troppo grande");
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > MAX_IMAGE_BYTES) throw new Error("troppo grande");
        const kind = sniffImage(buf);
        if (!kind) throw new Error("non è un JPEG o un PNG");
        const path = inlineStoragePath(url, kind.ext);
        const up = await fetchImpl(`${base}/storage/v1/object/${path}`, {
          method: "POST",
          headers: { ...auth, "Content-Type": kind.mime, "x-upsert": "true", "cache-control": "max-age=31536000" },
          body: buf,
        });
        if (!up.ok) throw new Error(`Storage HTTP ${up.status}`);
        map.set(url, publicUrl(base, path));
      } catch (e) {
        failed.push({ url, reason: e.message });
      }
      const done = map.size + failed.length;
      if (done % 100 === 0) log(`immagini nel testo: ${done}/${urls.length}`);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));

  const updates = [];
  for (const p of posts) {
    const content = rewriteImageUrls(p.content, map);
    if (content !== p.content) updates.push({ id: p.id, content, before: p.content });
  }
  return { updates, copied: map.size, failed, external };
}
