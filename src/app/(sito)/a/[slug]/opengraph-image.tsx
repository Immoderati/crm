import { getPostBySlug } from "@/lib/public/data";
import { OG_SIZE, ogImage } from "@/lib/public/og";
import { cleanSlug } from "@/lib/public/params";
import { formatPublicDate } from "@/lib/public/site";

export const alt = "Anteprima dell'articolo";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const post = await getPostBySlug(cleanSlug((await params).slug));
  if (!post) return ogImage({ title: "Articolo non trovato" });
  const footer = [post.author?.name, formatPublicDate(post.publishedAt), `${post.readingMinutes} min di lettura`]
    .filter(Boolean)
    .join("  ·  ");
  return ogImage({ title: post.title, kicker: post.categories[0]?.name, footer });
}
