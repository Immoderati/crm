// Scrittura del piano nel database (un'unica transazione) e copia delle immagini.
// Si può rilanciare: ciò che esiste già non viene toccato né sovrascritto, così
// le modifiche fatte nel CRM dopo l'import non si perdono.
import { isOldSiteUpload, MAX_IMAGE_BYTES, sniffImage, storagePath } from "./parse.mjs";

const CHUNK = 200;
function* chunks(arr, n = CHUNK) {
  for (let i = 0; i < arr.length; i += n) yield arr.slice(i, i + n);
}

/** Scrive autori, termini, articoli, allegati, relazioni e meta. `client` è un pg.Client. `transaction: false` se la transazione è già aperta (test). */
export async function writePlan(client, plan, { transaction = true } = {}) {
  const out = { authors: 0, terms: 0, posts: 0, attachments: 0, postTerms: 0, metas: 0 };
  const tx = (sql) => (transaction ? client.query(sql) : Promise.resolve());
  await tx("begin");
  try {
    for (const c of chunks(plan.authors)) {
      const r = await client.query(
        `insert into public.authors (id, login, nicename, display_name, registered_at)
         select * from unnest($1::bigint[], $2::text[], $3::text[], $4::text[], $5::timestamp[])
         on conflict do nothing`,
        [c.map((a) => a.id), c.map((a) => a.login), c.map((a) => a.nicename), c.map((a) => a.display_name), c.map((a) => a.registered)],
      );
      out.authors += r.rowCount;
    }

    for (const c of chunks(plan.terms)) {
      const r = await client.query(
        `insert into public.terms (id, wp_term_id, taxonomy, name, slug)
         select * from unnest($1::bigint[], $2::bigint[], $3::text[], $4::text[], $5::text[])
         on conflict do nothing`,
        [c.map((t) => t.id), c.map((t) => t.wpTermId), c.map((t) => t.taxonomy), c.map((t) => t.name), c.map((t) => t.slug)],
      );
      out.terms += r.rowCount;
    }
    // Genitori dopo i figli (chiave esterna), solo per le righe appena scritte con lo stesso slug.
    for (const c of chunks(plan.terms.filter((t) => t.parentId))) {
      await client.query(
        `update public.terms t set parent_id = v.parent
         from unnest($1::bigint[], $2::bigint[]) as v(id, parent)
         where t.id = v.id and t.parent_id is null and exists (select 1 from public.terms p where p.id = v.parent)`,
        [c.map((t) => t.id), c.map((t) => t.parentId)],
      );
    }

    const newPosts = new Set();
    for (const c of chunks(plan.posts, 100)) {
      const r = await client.query(
        `insert into public.posts (id, post_type, status, slug, title, content, excerpt, author_id, published_at, modified_at, comment_status)
         select v.id, 'post', v.status, v.slug, v.title, v.content, v.excerpt, v.author,
                coalesce(v.gmt::timestamp at time zone 'UTC', v.local::timestamp at time zone 'Europe/Rome'),
                v.mod::timestamp at time zone 'UTC', v.cs
         from unnest($1::bigint[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::bigint[], $8::text[], $9::text[], $10::text[], $11::text[])
           as v(id, status, slug, title, content, excerpt, author, gmt, local, mod, cs)
         on conflict (id) do nothing
         returning id`,
        [
          c.map((p) => p.id), c.map((p) => p.status), c.map((p) => p.slug), c.map((p) => p.title), c.map((p) => p.content),
          c.map((p) => p.excerpt), c.map((p) => p.authorId), c.map((p) => p.publishedGmt), c.map((p) => p.publishedLocal),
          c.map((p) => p.modifiedGmt), c.map((p) => p.commentStatus),
        ],
      );
      for (const row of r.rows) newPosts.add(Number(row.id));
      out.posts += r.rowCount;
    }

    for (const c of chunks(plan.attachments)) {
      const r = await client.query(
        `insert into public.posts (id, post_type, status, title, guid, mime_type)
         select * from unnest($1::bigint[], array_fill('attachment'::text, array[cardinality($1)]), array_fill('inherit'::text, array[cardinality($1)]), $2::text[], $3::text[], $4::text[])
         on conflict (id) do nothing`,
        [c.map((a) => a.id), c.map((a) => a.title), c.map((a) => a.guid), c.map((a) => a.mime)],
      );
      out.attachments += r.rowCount;
    }

    // Relazioni e meta solo per gli articoli scritti ora: un secondo giro non duplica nulla.
    for (const c of chunks(plan.postTerms.filter((r) => newPosts.has(r.postId)), 1000)) {
      const r = await client.query(
        `insert into public.post_terms (post_id, term_id)
         select * from unnest($1::bigint[], $2::bigint[]) on conflict do nothing`,
        [c.map((r) => r.postId), c.map((r) => r.termId)],
      );
      out.postTerms += r.rowCount;
    }
    for (const c of chunks(plan.metas.filter((m) => newPosts.has(m.postId)), 1000)) {
      const r = await client.query(
        `insert into public.post_meta (post_id, meta_key, meta_value)
         select * from unnest($1::bigint[], $2::text[], $3::text[])`,
        [c.map((m) => m.postId), c.map((m) => m.key), c.map((m) => m.value)],
      );
      out.metas += r.rowCount;
    }

    // Come WordPress: `count` = articoli pubblicati con quel termine.
    await client.query(
      `update public.terms t set count = (
         select count(*) from public.post_terms pt join public.posts p on p.id = pt.post_id
         where pt.term_id = t.id and p.post_type = 'post' and p.status = 'publish')`,
    );
    await client.query("select private.sync_wp_sequences()");
    await tx("commit");
  } catch (e) {
    await tx("rollback");
    throw e;
  }
  return out;
}

/** Crea il bucket pubblico "media" (solo JPEG/PNG) se non c'è ancora. */
export async function ensureMediaBucket(base, auth, fetchImpl = fetch) {
  const bucket = await fetchImpl(`${base}/storage/v1/bucket`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({
      id: "media",
      name: "media",
      public: true,
      file_size_limit: MAX_IMAGE_BYTES,
      allowed_mime_types: ["image/jpeg", "image/png"],
    }),
  });
  // Esiste già: Supabase risponde 400/409 con "already exists".
  if (!bucket.ok && !/already exists|Duplicate/i.test(await bucket.text())) throw new Error(`bucket media: HTTP ${bucket.status}`);
}

/**
 * Copia le copertine dal vecchio sito nello Storage di Supabase (bucket pubblico "media").
 * Il vecchio sito è considerato non fidato: indirizzi solo https://immoderati.it/wp-content/uploads,
 * nessun redirect, massimo 10 MB, e il file deve essere davvero JPEG/PNG (si guardano i
 * byte, non il Content-Type). Il tipo registrato nello Storage è quello verificato.
 * `fetchImpl` è sostituibile nei test.
 */
export async function copyImages(client, { supabaseUrl, secretKey, fetchImpl = fetch, concurrency = 6, log = () => {} }) {
  const base = supabaseUrl.replace(/\/+$/, "");
  const auth = { Authorization: `Bearer ${secretKey}`, apikey: secretKey };

  await ensureMediaBucket(base, auth, fetchImpl);

  const { rows } = await client.query(
    "select id, guid from public.posts where post_type = 'attachment' and storage_path is null and mime_type like 'image/%' order by id",
  );
  const stats = { copied: 0, skipped: 0, failed: [] };
  let next = 0;
  async function worker() {
    while (next < rows.length) {
      const { id, guid } = rows[next++];
      try {
        if (!isOldSiteUpload(guid)) throw new Error("indirizzo non ammesso");
        const res = await fetchImpl(guid, { redirect: "manual", signal: AbortSignal.timeout(30_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const declared = Number(res.headers.get("content-length") ?? 0);
        if (declared > MAX_IMAGE_BYTES) throw new Error("troppo grande");
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > MAX_IMAGE_BYTES) throw new Error("troppo grande");
        const kind = sniffImage(buf);
        if (!kind) throw new Error("non è un'immagine riconosciuta");
        const path = storagePath(id, kind.ext);
        const up = await fetchImpl(`${base}/storage/v1/object/${path}`, {
          method: "POST",
          headers: { ...auth, "Content-Type": kind.mime, "x-upsert": "true", "cache-control": "max-age=31536000" },
          body: buf,
        });
        if (!up.ok) throw new Error(`Storage HTTP ${up.status}`);
        await client.query("update public.posts set storage_path = $2, mime_type = $3 where id = $1", [id, path, kind.mime]);
        stats.copied++;
      } catch (e) {
        stats.failed.push({ id, guid, reason: e.message });
      }
      if ((stats.copied + stats.failed.length) % 100 === 0) log(`immagini: ${stats.copied + stats.failed.length}/${rows.length}`);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return stats;
}
