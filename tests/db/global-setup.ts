// Prepara un database di prova USA E GETTA prima dei test del database:
//   1. controlla che l'indirizzo sia locale (mai il database live);
//   2. ricrea da zero il database "immoderati_test";
//   3. applica la finta base di Supabase (supabase-shim.sql);
//   4. applica TUTTE le migrazioni con lo stesso script del deploy
//      (scripts/migrate.mjs), così si prova anche quello.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { adminUrl, testUrl } from "./config";

export default async function setup() {
  const root = new pg.Client({ connectionString: adminUrl() });
  try {
    await root.connect();
  } catch (e) {
    throw new Error(
      `Test del database: Postgres non raggiungibile su ${adminUrl()}.\n` +
        "Avvialo con: docker run -d --name immoderati-test-db -p 54329:5432 -e POSTGRES_PASSWORD=postgres postgres:17\n" +
        `(errore: ${(e as Error).message})`,
    );
  }
  await root.query("drop database if exists immoderati_test with (force)");
  await root.query("create database immoderati_test");
  await root.end();

  const db = new pg.Client({ connectionString: testUrl() });
  await db.connect();
  await db.query(readFileSync(path.join(__dirname, "supabase-shim.sql"), "utf8"));
  await db.end();

  execFileSync(process.execPath, ["scripts/migrate.mjs"], {
    cwd: path.join(__dirname, "..", ".."),
    env: { ...process.env, DATABASE_URL: testUrl(), MIGRATE_FORCE: "1", DATABASE_SSL: "off", VERCEL_ENV: "" },
    stdio: "inherit",
  });
}
