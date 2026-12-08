import type { Metadata } from "next";
import { Newsreader } from "next/font/google";
import { Suspense } from "react";
import { SiteFooter, SiteHeader, SiteHeaderFallback } from "@/components/public/site-chrome";
import { Toaster } from "@/components/public/share";

// Carattere dei titoli e del testo degli articoli: un serif da giornale,
// variabile (pesi e dimensione ottica), solo nel sito pubblico.
const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin", "latin-ext"],
  style: ["normal", "italic"],
  axes: ["opsz"],
  display: "swap",
});

// Anteprime grandi in Google (Discover, Notizie) e snippet senza limiti.
export const metadata: Metadata = {
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
  },
};

// Parte pubblica del sito: si legge senza account.
export default function SitoLayout({ children }: LayoutProps<"/">) {
  return (
    <div className={`${newsreader.variable} flex min-h-dvh flex-col`}>
      <a
        href="#contenuto"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Vai al contenuto
      </a>
      <Suspense fallback={<SiteHeaderFallback />}>
        <SiteHeader />
      </Suspense>
      <main id="contenuto" className="flex-1">
        {children}
      </main>
      <SiteFooter />
      <Toaster />
    </div>
  );
}
