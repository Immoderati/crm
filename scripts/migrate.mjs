// Migrazioni automatiche, come Flyway: a ogni deploy di produzione applica, in
// ordine, i file di supabase/migrations non ancora registrati.
// Usa la stessa tabella del CLI Supabase (supabase_migrations.schema_migrations),
// quindi i due strumenti non si pestano i piedi.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

const dir = path.join(process.cwd(), "supabase", "migrations");
const url = process.env.DATABASE_URL;

if (process.env.VERCEL_ENV !== "production" && process.env.MIGRATE_FORCE !== "1") {
  console.log("[migrate] non è un deploy di produzione: salto le migrazioni.");
  process.exit(0);
}
if (!url) {
  console.error("[migrate] DATABASE_URL non impostata su Vercel: impossibile applicare le migrazioni.");
  process.exit(1);
}

const files = (await readdir(dir)).filter((f) => /^\d{14}_.+\.sql$/.test(f)).sort();
const client = new pg.Client({ connectionString: url, ssl: process.env.DATABASE_SSL === "off" ? false : { rejectUnauthorized: false } });
await client.connect();

try {
  // Un solo deploy alla volta.
  await client.query("select pg_advisory_lock(hashtext('immoderati-migrate'))");
  await client.query("create schema if not exists supabase_migrations");
  await client.query(
    "create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text)",
  );
  const { rows } = await client.query("select version from supabase_migrations.schema_migrations");
  const done = new Set(rows.map((r) => r.version));

  let applied = 0;
  for (const file of files) {
    const [version, ...rest] = file.replace(/\.sql$/, "").split("_");
    if (done.has(version)) continue;
    const sql = await readFile(path.join(dir, file), "utf8");
    console.log(`[migrate] applico ${file}`);
    try {
      await client.query("begin");
      await client.query(sql);
      await client.query(
        "insert into supabase_migrations.schema_migrations (version, name, statements) values ($1, $2, $3)",
        [version, rest.join("_"), [sql]],
      );
      await client.query("commit");
      applied++;
    } catch (e) {
      await client.query("rollback");
      console.error(`[migrate] ERRORE in ${file}: ${e.message}`);
      process.exitCode = 1;
      break;
    }
  }
  if (!process.exitCode) console.log(`[migrate] fatto: ${applied} migrazioni applicate, ${done.size} già presenti.`);
} finally {
  await client.end();
}
