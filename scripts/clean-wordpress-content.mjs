// Pulisce il testo degli articoli importati da WordPress (HTML, blocchi, codici
// tra parentesi quadre -> testo semplice del CRM).
//
//   node scripts/clean-wordpress-content.mjs [--dry-run] [--images] [--undo] [--only 7,12]
//
// Variabili: DATABASE_URL (Session pooler); con --images anche
// NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY.
// Prima di riscrivere un articolo ne salva il testo originale in
// private.post_content_originals. Si può rilanciare senza danni.
// --undo rimette gli originali (attenzione: cancella le modifiche fatte dopo).
// Vedi docs/brain/importazione.md ("Pulizia del testo").
import pg from "pg";
import { cleanImages, cleanPosts, undoClean } from "./wp-clean/run.mjs";

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--") && !/^--only/.test(a)));
const onlyArg = args.indexOf("--only");
const only = onlyArg >= 0 ? (args[onlyArg + 1] ?? "").split(",").map((s) => Number(s.trim())).filter(Number.isInteger) : null;

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL non impostata.");
  process.exit(1);
}
const client = new pg.Client({ connectionString: url, ssl: process.env.DATABASE_SSL === "off" ? false : { rejectUnauthorized: false } });
await client.connect();
try {
  if (flags.has("--undo")) {
    console.log("Ripristinati:", await undoClean(client, { only }));
    process.exit(0);
  }
  const s = await cleanPosts(client, { dryRun: flags.has("--dry-run"), only });
  console.log(`Articoli visti: ${s.seen}; da pulire: ${s.cleaned}; già testo semplice: ${s.untouched}.`);
  if (s.emptied.length) console.warn(`Non toccati (il testo sarebbe sparito): ${s.emptied.join(", ")}`);
  if (flags.has("--dry-run")) {
    for (const t of s.todo.filter((t) => !only || only.includes(Number(t.id)))) {
      if (only) console.log(`\n=== ${t.id} ===\n${t.after}`);
    }
    process.exit(0);
  }
  if (flags.has("--images")) {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const secretKey = process.env.SUPABASE_SECRET_KEY;
    if (!supabaseUrl || !secretKey) throw new Error("--images richiede NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY");
    const r = await cleanImages(client, { supabaseUrl, secretKey, log: console.log });
    console.log(`Immagini: copiate ${r.copied}; articoli aggiornati ${r.updated}; di altri siti (non copiate) ${r.external}; non riuscite ${r.failed.length}`);
    for (const f of r.failed.slice(0, 50)) console.log(`  ${f.url}: ${f.reason}`);
  }
} finally {
  await client.end();
}
