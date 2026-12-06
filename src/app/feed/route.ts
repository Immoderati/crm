import { getFeedPosts } from "@/lib/public/data";
import { SITE_NAME, SITE_TAGLINE, absolute, extractSources, paths, plainText, summarize } from "@/lib/public/site";

// Feed RSS 2.0 degli ultimi articoli pubblicati (stesso indirizzo di WordPress: /feed).
function esc(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

export async function GET() {
  const posts = await getFeedPosts();
  const items = posts
    .map((p) => {
      const url = absolute(paths.post(p.slug));
      const sources = extractSources(p.content);
      const body =
        plainText(p.content)
          .split(/\n{2,}/)
          .map((para) => `<p>${esc(para)}</p>`)
          .join("") +
        (sources.length
          ? `<h3>Fonti</h3><ol>${sources.map((s) => `<li><a href="${esc(s.url)}">${esc(s.host)}</a></li>`).join("")}</ol>`
          : "");
      return [
        "<item>",
        `<title>${esc(p.title)}</title>`,
        `<link>${esc(url)}</link>`,
        `<guid isPermaLink="true">${esc(url)}</guid>`,
        p.publishedAt ? `<pubDate>${new Date(p.publishedAt).toUTCString()}</pubDate>` : "",
        p.author ? `<dc:creator>${esc(p.author.name)}</dc:creator>` : "",
        ...p.categories.map((c) => `<category>${esc(c.name)}</category>`),
        `<description>${esc(summarize(p.excerpt, p.content, 400))}</description>`,
        `<content:encoded>${esc(body)}</content:encoded>`,
        p.cover ? `<enclosure url="${esc(p.cover.url)}" type="image/jpeg" length="0" />` : "",
        "</item>",
      ].join("");
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel>
<title>${esc(SITE_NAME)}</title>
<link>${esc(absolute("/"))}</link>
<description>${esc(SITE_TAGLINE)}</description>
<language>it-IT</language>
<atom:link href="${esc(absolute("/feed"))}" rel="self" type="application/rss+xml" />
${posts[0]?.publishedAt ? `<lastBuildDate>${new Date(posts[0].publishedAt).toUTCString()}</lastBuildDate>` : ""}
${items}
</channel>
</rss>`;

  return new Response(xml, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
}
