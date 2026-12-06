import { OG_SIZE, ogImage } from "@/lib/public/og";
import { SITE_TAGLINE } from "@/lib/public/site";

export const alt = "Immoderati";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return ogImage({ title: SITE_TAGLINE, footer: "Notizie con le fonti, facili da condividere" });
}
