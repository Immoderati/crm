import { getAllPostsForIndex } from "@/lib/public/data";
import { llmsTxt } from "@/lib/public/llms";

// /llms.txt: riassunto del sito per i modelli linguistici (effetto non provato,
// vedi lib/public/llms.ts).
export async function GET() {
  const posts = await getAllPostsForIndex(50);
  return new Response(llmsTxt(posts), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
