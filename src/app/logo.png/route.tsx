import { logoImage } from "@/lib/public/og";

// /logo.png: logo dell'editore per i dati strutturati (JSON-LD) e i motori.
export function GET() {
  return logoImage();
}
