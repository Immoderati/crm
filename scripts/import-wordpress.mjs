// Importa nel CRM l'archivio del vecchio sito WordPress.
//
//   node scripts/import-wordpress.mjs <file.jsonl[.gz] | https://...> [--dry-run] [--images]
//
// Variabili: DATABASE_URL (stringa del Session pooler, come per le migrazioni);
// con --images anche NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY.
// Si può rilanciare senza danni: non sovrascrive nulla. Vedi docs/brain/importazione.md.
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import pg from "pg";
import { buildPlan, parseExport } from "./wp-import/parse.mjs";
import { copyImages, writePlan } from "./wp-import/write.mjs";

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const source = args.find((a) => !a.startsWith("--"));
if (!source) {
  console.error("Uso: node scripts/import-wordpress.mjs <file.jsonl[.gz] | https://...> [--dry-run] [--images]");
  process.exit(2);
}

let raw;
if (/^https:\/\//.test(source)) {
  const res = await fetch(source);
  if (!res.ok) throw new Error(`scaricamento dell'export: HTTP ${res.status}`);
  raw = Buffer.from(await res.arrayBuffer());
} else {
  raw = await readFile(source);
}
const text = (raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw).toString("utf8");

const data = parseExport(text);
const plan = buildPlan(data);
console.log(
  `Export: ${plan.authors.length} autori, ${plan.posts.length} articoli, ${plan.terms.length} termini, ` +
    `${plan.postTerms.length} relazioni, ${plan.metas.length} meta, ${plan.attachments.length} copertine.`,
);
if (data.bad) console.warn(`Righe illeggibili ignorate: ${data.bad}`);
if (Object.keys(plan.skipped).length) console.warn("Righe saltate per stato sconosciuto:", plan.skipped);
for (const w of plan.warnings) console.warn("Attenzione:", w);
if (flags.has("--dry-run")) process.exit(0);

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL non impostata.");
  process.exit(1);
}
const client = new pg.Client({ connectionString: url, ssl: process.env.DATABASE_SSL === "off" ? false : { rejectUnauthorized: false } });
await client.connect();
try {
  const written = await writePlan(client, plan);
  console.log("Scritto (le righe già presenti non contano):", written);
  if (flags.has("--images")) {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const secretKey = process.env.SUPABASE_SECRET_KEY;
    if (!supabaseUrl || !secretKey) throw new Error("--images richiede NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY");
    const s = await copyImages(client, { supabaseUrl, secretKey, log: console.log });
    console.log(`Immagini copiate: ${s.copied}; non copiate: ${s.failed.length}`);
    for (const f of s.failed.slice(0, 50)) console.log(`  ${f.id} ${f.guid}: ${f.reason}`);
  }
} finally {
  await client.end();
}
