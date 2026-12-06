import type { SVGProps } from "react";
import { BRAND_PATHS } from "./brand-paths";

export type Network = "whatsapp" | "telegram" | "x" | "facebook" | "linkedin" | "bluesky" | "email";

type IconProps = SVGProps<SVGSVGElement> & { network: Exclude<Network, "email"> };

export function BrandIcon({ network, ...props }: IconProps) {
  if (network === "linkedin") {
    // Disegnato a mano (il marchio LinkedIn non è in Simple Icons).
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
        <rect x="3" y="9" width="4" height="12" rx="0.6" />
        <circle cx="5" cy="4.8" r="2.3" />
        <path d="M10 9h3.8v1.7c.6-1.1 2-2 3.9-2 3.2 0 4.3 2 4.3 5.2V21h-4v-6.3c0-1.6-.3-2.8-1.9-2.8-1.7 0-2.1 1.2-2.1 2.8V21h-4z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
      <path d={BRAND_PATHS[network]} />
    </svg>
  );
}

// Colori ufficiali, usati come sfondo dei cerchi nel pannello "Condividi".
export const NETWORK_STYLE: Record<Network, { label: string; circle: string }> = {
  whatsapp: { label: "WhatsApp", circle: "bg-[#25D366] text-white" },
  telegram: { label: "Telegram", circle: "bg-[#26A5E4] text-white" },
  x: { label: "X", circle: "bg-black text-white ring-1 ring-white/15" },
  facebook: { label: "Facebook", circle: "bg-[#0866FF] text-white" },
  linkedin: { label: "LinkedIn", circle: "bg-[#0A66C2] text-white" },
  bluesky: { label: "Bluesky", circle: "bg-[#1185FE] text-white" },
  email: { label: "Email", circle: "bg-muted text-foreground ring-1 ring-border" },
};

export function shareHref(network: Network, url: string, title: string) {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(title);
  const both = encodeURIComponent(`${title} ${url}`);
  switch (network) {
    case "whatsapp":
      return `https://wa.me/?text=${both}`;
    case "telegram":
      return `https://t.me/share/url?url=${u}&text=${t}`;
    case "x":
      return `https://x.com/intent/tweet?url=${u}&text=${t}`;
    case "facebook":
      return `https://www.facebook.com/sharer/sharer.php?u=${u}`;
    case "linkedin":
      return `https://www.linkedin.com/sharing/share-offsite/?url=${u}`;
    case "bluesky":
      return `https://bsky.app/intent/compose?text=${both}`;
    case "email":
      return `mailto:?subject=${t}&body=${encodeURIComponent(`${title}\n\n${url}`)}`;
  }
}

export const NETWORKS: Network[] = ["whatsapp", "telegram", "x", "facebook", "linkedin", "bluesky", "email"];
