import { jsonLdGraph, serializeJsonLd } from "@/lib/public/seo";

// Dati strutturati schema.org della pagina (un solo blocco con @graph).
export function JsonLd({ nodes }: { nodes: Record<string, unknown>[] }) {
  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLdGraph(nodes)) }} />
  );
}
