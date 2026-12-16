// Import dell'archivio WordPress: lettura dell'export e costruzione del piano.
// Logica pura (nessuna rete, nessun database): si prova in tests/unit/wp-import.test.ts.
//
// Formato dell'export: JSON Lines, una riga per oggetto, {"t": tipo, "row": {...}}
// con tipi post, term, term_rel, meta, attachment, user (nessuna email né password).

/** Tipi di riga che l'importer conosce; il resto si ignora. */
const KNOWN = new Set(["post", "term", "term_rel", "meta", "attachment", "user"]);

/** Tassonomie importate. "author" (Co-Authors Plus) e "post_format" restano fuori. */
export const TAXONOMIES = ["category", "post_tag"];

/** Meta importati: SEO di Yoast e copertina. Il resto dell'export non c'è. */
export const META_KEYS = ["_thumbnail_id", "_yoast_wpseo_metadesc", "_yoast_wpseo_title"];

/** Stati WordPress che il flusso del CRM conosce; "pitch" (Edit Flow) diventa bozza. */
const STATUS_MAP = { publish: "publish", private: "private", draft: "draft", pending: "pending", pitch: "draft" };

/** Legge il testo JSONL dell'export e raggruppa le righe per tipo. */
export function parseExport(text) {
  const data = { post: [], term: [], term_rel: [], meta: [], attachment: [], user: [] };
  let bad = 0;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let o;
    try {
      o = JSON.parse(line);
    } catch {
      bad++;
      continue;
    }
    if (o && KNOWN.has(o.t) && o.row && typeof o.row === "object") data[o.t].push(o.row);
  }
  return { ...data, bad };
}

const zero = (s) => !s || /^0000-00-00/.test(s);

/** WordPress salva i nomi dei termini con le entità HTML ("Economia &amp; Finanza"). */
export function decodeTermName(name) {
  const named = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&nbsp;": " " };
  return String(name ?? "")
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => safeCode(parseInt(h, 16), m))
    .replace(/&#(\d+);/g, (m, n) => safeCode(Number(n), m))
    .replace(/&[a-z]+;/gi, (m) => named[m.toLowerCase()] ?? m);
}
function safeCode(n, fallback) {
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : fallback;
}

/** Intero positivo da una stringa WordPress, altrimenti null. */
export function wpId(v) {
  return /^[0-9]+$/.test(String(v ?? "")) && Number(v) > 0 ? Number(v) : null;
}

/**
 * Costruisce il piano di scrittura. Non tocca la rete.
 * - articoli: tutti i post con stato noto (pitch → bozza, con il meta `_wp_original_status`);
 * - termini: tutte le categorie + i tag usati da un articolo importato;
 * - id dei termini = term_taxonomy_id (come richiede lo schema), `wp_term_id` = term_id;
 * - autori: tutti gli utenti, senza email (l'export non la contiene).
 */
export function buildPlan(data) {
  const warnings = [];
  const authors = data.user
    .map((u) => ({
      id: wpId(u.ID),
      login: String(u.user_login ?? "").trim(),
      nicename: String(u.user_nicename ?? "").trim() || null,
      display_name: String(u.display_name ?? "").trim() || null,
      registered: zero(u.user_registered) ? null : u.user_registered,
    }))
    .filter((a) => a.id && a.login);
  const authorIds = new Set(authors.map((a) => a.id));

  const posts = [];
  const skipped = {};
  for (const p of data.post) {
    const id = wpId(p.ID);
    const status = STATUS_MAP[p.post_status];
    if (!id || !status || (p.post_type && p.post_type !== "post")) {
      skipped[p.post_status ?? "?"] = (skipped[p.post_status ?? "?"] ?? 0) + 1;
      continue;
    }
    const gmt = zero(p.post_date_gmt) ? null : p.post_date_gmt;
    const modGmt = zero(p.post_modified_gmt) ? null : p.post_modified_gmt;
    const authorId = wpId(p.post_author);
    posts.push({
      id,
      status,
      originalStatus: p.post_status,
      slug: String(p.post_name ?? ""),
      title: String(p.post_title ?? ""),
      content: String(p.post_content ?? ""),
      excerpt: String(p.post_excerpt ?? ""),
      authorId: authorId && authorIds.has(authorId) ? authorId : null,
      // Le date GMT sono la regola; se mancano (0000-00-00) si usa la data locale (ora di Roma).
      publishedGmt: gmt,
      publishedLocal: gmt || zero(p.post_date) ? null : p.post_date,
      modifiedGmt: modGmt,
      commentStatus: p.comment_status === "closed" ? "closed" : "open",
    });
  }
  const postIds = new Set(posts.map((p) => p.id));

  // Termini: term_id -> term_taxonomy_id si ricava dalle relazioni.
  const ttOf = new Map();
  for (const r of data.term_rel) if (r.term_id && r.term_taxonomy_id) ttOf.set(String(r.term_id), String(r.term_taxonomy_id));

  const rels = [];
  const usedTerm = new Set();
  for (const r of data.term_rel) {
    const post = wpId(r.object_id);
    if (!post || !postIds.has(post) || !TAXONOMIES.includes(r.taxonomy)) continue;
    rels.push({ postId: post, termTaxId: wpId(r.term_taxonomy_id), wpTermId: String(r.term_id) });
    usedTerm.add(String(r.term_id));
  }

  const takenIds = new Set([...ttOf.values()].map(Number));
  const termByWp = new Map();
  const terms = [];
  for (const t of data.term) {
    if (!TAXONOMIES.includes(t.taxonomy)) continue;
    const wp = String(t.term_id);
    if (t.taxonomy === "post_tag" && !usedTerm.has(wp)) continue;
    let id = ttOf.has(wp) ? Number(ttOf.get(wp)) : null;
    if (id === null) {
      // Categoria senza articoli: l'export non ne dà il term_taxonomy_id.
      const guess = wpId(wp);
      if (guess && !takenIds.has(guess)) id = guess;
      else {
        warnings.push(`termine ${wp} (${t.slug}) senza id libero: saltato`);
        continue;
      }
      takenIds.add(id);
    }
    const term = {
      parentId: null,
      id,
      wpTermId: wpId(wp),
      taxonomy: t.taxonomy,
      name: decodeTermName(t.name),
      slug: String(t.slug ?? ""),
      parentWp: wpId(t.parent) ? String(t.parent) : null,
    };
    termByWp.set(wp, term);
    terms.push(term);
  }
  for (const t of terms) t.parentId = t.parentWp && termByWp.has(t.parentWp) ? termByWp.get(t.parentWp).id : null;

  const termIdByTax = new Map(terms.map((t) => [t.id, t]));
  const postTerms = rels
    .filter((r) => r.termTaxId && termIdByTax.has(r.termTaxId))
    .map((r) => ({ postId: r.postId, termId: r.termTaxId }));

  const metas = [];
  for (const m of data.meta) {
    const post = wpId(m.post_id);
    if (!post || !postIds.has(post) || !META_KEYS.includes(m.meta_key)) continue;
    metas.push({ postId: post, key: m.meta_key, value: m.meta_value == null ? null : String(m.meta_value) });
  }
  for (const p of posts) if (p.originalStatus !== p.status) metas.push({ postId: p.id, key: "_wp_original_status", value: p.originalStatus });

  // Allegati: servono solo quelli citati come copertina.
  const thumbIds = new Set(metas.filter((m) => m.key === "_thumbnail_id").map((m) => wpId(m.value)).filter(Boolean));
  const attachments = [];
  for (const a of data.attachment) {
    const id = wpId(a.ID);
    if (!id || postIds.has(id)) continue;
    if (!thumbIds.has(id)) continue;
    attachments.push({
      id,
      guid: String(a.guid ?? ""),
      mime: String(a.post_mime_type ?? "").startsWith("image/") ? String(a.post_mime_type) : "",
      title: String(a.post_title ?? ""),
    });
  }
  const attachIds = new Set(attachments.map((a) => a.id));
  const danglingCovers = [...thumbIds].filter((i) => !attachIds.has(i)).length;
  if (danglingCovers) warnings.push(`${danglingCovers} copertine puntano a un allegato assente dall'export`);

  return { authors, posts, terms, postTerms, metas, attachments, skipped, warnings };
}

// ---- Immagini ------------------------------------------------------------

/** Dimensione massima accettata per un'immagine. */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

/**
 * Riconosce un'immagine dai primi byte, ignorando ciò che dice il vecchio sito
 * (nome, Content-Type): restituisce { mime, ext } o null. SVG, HTML, PHP e
 * qualunque altra cosa sono rifiutati.
 */
export function sniffImage(buf) {
  const b = Buffer.from(buf.subarray(0, 16));
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: "png" };
  if (b.length >= 6 && /^GIF8[79]a$/.test(b.subarray(0, 6).toString("latin1"))) return { mime: "image/gif", ext: "gif" };
  if (b.length >= 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return { mime: "image/webp", ext: "webp" };
  return null;
}

/** Solo https://immoderati.it/wp-content/uploads/... (o www.): niente altri indirizzi, niente porte. */
export function isOldSiteUpload(guid) {
  let u;
  try {
    u = new URL(guid);
  } catch {
    return false;
  }
  return u.protocol === "https:" && (u.hostname === "immoderati.it" || u.hostname === "www.immoderati.it") && !u.port && !u.username && u.pathname.startsWith("/wp-content/uploads/");
}

/** Percorso nello Storage: solo l'ID e l'estensione verificata (i nomi originali hanno accenti e spazi). */
export function storagePath(id, ext) {
  return `media/wp/${id}.${ext}`;
}
