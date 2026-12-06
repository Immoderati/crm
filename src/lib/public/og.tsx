import { ImageResponse } from "next/og";
import { SITE_NAME, SITE_TAGLINE } from "./site";

// Immagine di anteprima per i social (1200x630): titolo grande, autore, data
// e marchio. Colori del marchio fissi (le anteprime non hanno tema scuro).
export const OG_SIZE = { width: 1200, height: 630 };

const BRAND = "#d4323a";

export function ogImage({ title, kicker, footer }: { title: string; kicker?: string; footer?: string }) {
  const size = title.length > 110 ? 50 : title.length > 70 ? 60 : 72;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#fbfbfc",
          padding: "64px 72px",
          position: "relative",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 18, background: BRAND, display: "flex" }} />
        <div
          style={{
            position: "absolute",
            right: -120,
            top: -160,
            width: 520,
            height: 520,
            borderRadius: 9999,
            background: "rgba(212,50,58,0.10)",
            display: "flex",
          }}
        />
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 16,
              background: BRAND,
              color: "white",
              fontSize: 40,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: "serif",
            }}
          >
            I
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 34, fontWeight: 700, color: "#1d1f24" }}>{SITE_NAME}</div>
            <div style={{ fontSize: 22, color: "#6b6f78" }}>{kicker ?? SITE_TAGLINE}</div>
          </div>
        </div>
        <div
          style={{
            display: "flex",
            fontSize: size,
            lineHeight: 1.12,
            fontWeight: 700,
            color: "#16181d",
            letterSpacing: -1,
            maxWidth: 1040,
          }}
        >
          {title.length > 160 ? `${title.slice(0, 157)}…` : title}
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 26, color: "#4b4f58" }}>
          <div style={{ display: "flex" }}>{footer ?? ""}</div>
          <div style={{ display: "flex", color: BRAND, fontWeight: 700 }}>Con le fonti</div>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}

// Logo quadrato 512×512 per i dati strutturati (editore) e i motori di ricerca.
export const LOGO_SIZE = { width: 512, height: 512 };

export function logoImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: BRAND,
          color: "white",
          fontSize: 340,
          fontWeight: 700,
          fontFamily: "serif",
        }}
      >
        I
      </div>
    ),
    LOGO_SIZE,
  );
}
