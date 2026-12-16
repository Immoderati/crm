// Logica della pulizia del testo, separata dalla riga di comando per poterla
// provare su un database di test (tests/db/wp-clean.test.ts).
import { needsCleaning, wpToText } from "./convert.mjs";
import { copyInlineImages } from "./images.mjs";

/**
 * Pulisce gli articoli che non sono ancora stati puliti: salva il testo
 * originale in private.post_content_originals e riscrive posts.content.
 * Tutto in una transazione. Con `dryRun` non scrive nulla.
 * Si può rilanciare: gli articoli già puliti hanno la loro copia e si saltano.
 * @param {import('pg').ClientBase} client
 * @param {{ dryRun?: boolean, only?: number[] | null, transaction?: boolean }} [opts]
 */
export async function cleanPosts(client, { dryRun = false, only = null, transaction = true } = {}) {
  const tx = async (sql) => {
    if (transaction) await client.query(sql);
  };
  const { rows } = await client.query(
    `select p.id, p.content from public.posts p
      where p.post_type = 'post'
        and not exists (select 1 from private.post_content_originals o where o.post_id = p.id)
        and ($1::bigint[] is null or p.id = any($1))
      order by p.id`,
    [only],
  );
  const stats = { seen: rows.length, cleaned: 0, untouched: 0, emptied: [], samples: [] };
  const todo = [];
  for (const { id, content } of rows) {
    if (!needsCleaning(content)) {
      stats.untouched++;
      continue;
    }
    const text = wpToText(content);
    if (!text && content.trim()) {
      stats.emptied.push(id); // il testo sparirebbe: non si tocca, lo si segnala
      continue;
    }
    todo.push({ id, before: content, after: text });
  }
  stats.cleaned = todo.length;
  stats.samples = todo.slice(0, 3);
  if (dryRun) return { ...stats, todo };

  await tx("begin");
  try {
    for (const t of todo) {
      await client.query("insert into private.post_content_originals (post_id, content) values ($1, $2) on conflict do nothing", [t.id, t.before]);
      // "and content = $3": se qualcuno ha modificato l'articolo nel frattempo, non lo si tocca.
      const r = await client.query("update public.posts set content = $2 where id = $1 and content = $3", [t.id, t.after, t.before]);
      if (r.rowCount !== 1) throw new Error(`articolo ${t.id} modificato durante la pulizia: riprova`);
    }
    await tx("commit");
  } catch (e) {
    await tx("rollback");
    throw e;
  }
  return stats;
}

/** Copia le immagini dei testi puliti nello Storage e ne aggiorna gli indirizzi. */
export async function cleanImages(client, opts) {
  const { rows } = await client.query(
    `select id, content from public.posts where post_type = 'post' and content ~ '(^|\n)!\\[[^\\]\n]*\\]\\(https://[^ )]+\\)'`,
  );
  const r = await copyInlineImages(rows, opts);
  for (const u of r.updates) {
    await client.query("update public.posts set content = $2 where id = $1 and content = $3", [u.id, u.content, u.before]);
  }
  return { posts: rows.length, updated: r.updates.length, copied: r.copied, failed: r.failed, external: r.external };
}

/**
 * Rimette il testo originale degli articoli puliti e cancella la copia.
 * @param {import('pg').ClientBase} client
 * @param {{ only?: number[] | null, transaction?: boolean }} [opts]
 */
export async function undoClean(client, { only = null, transaction = true } = {}) {
  const tx = async (sql) => {
    if (transaction) await client.query(sql);
  };
  await tx("begin");
  try {
    const r = await client.query(
      `update public.posts p set content = o.content
         from private.post_content_originals o
        where o.post_id = p.id and ($1::bigint[] is null or p.id = any($1))`,
      [only],
    );
    await client.query("delete from private.post_content_originals where $1::bigint[] is null or post_id = any($1)", [only]);
    await tx("commit");
    return { restored: r.rowCount };
  } catch (e) {
    await tx("rollback");
    throw e;
  }
}
