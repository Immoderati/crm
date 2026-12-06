import { notFound, permanentRedirect } from "next/navigation";
import { getPostSlugById } from "@/lib/public/data";
import { paths } from "@/lib/public/site";

// Link breve per numero (come "?p=123" di WordPress): /p/123 porta all'articolo
// con un redirect permanente; un numero che non esiste risponde 404.
export async function GET(_req: Request, ctx: RouteContext<"/p/[id]">) {
  const { id } = await ctx.params;
  const slug = /^\d+$/.test(id) ? await getPostSlugById(Number(id)) : null;
  if (!slug) notFound();
  permanentRedirect(paths.post(slug));
}
