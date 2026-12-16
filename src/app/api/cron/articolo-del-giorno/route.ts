import { timingSafeEqual } from "node:crypto";
import { runDailyArticle } from "@/lib/daily/run";

// Articolo del giorno: lo chiama il cron di Vercel (vercel.json) ogni mattina.
// Vercel manda "Authorization: Bearer <CRON_SECRET>": senza il segreto giusto
// nessuno può farlo partire (costa soldi di IA). L'articolo finisce in
// revisione, non si pubblica da solo.

// Massimo di Vercel Hobby con Fluid compute: scelta del tema + scrittura.
export const maxDuration = 300;
export const dynamic = "force-dynamic";

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const got = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function GET(request: Request) {
  if (!authorized(request)) return Response.json({ error: "Non autorizzato." }, { status: 401 });
  const result = await runDailyArticle();
  return Response.json(result, { status: result.status === "failed" ? 500 : 200 });
}
