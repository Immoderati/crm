"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Link2, Mail, Share2, X as Close } from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandIcon, NETWORKS, NETWORK_STYLE, shareHref, type Network } from "./brand-icons";

// Condivisione "Social First": un clic apre il foglio di condivisione del
// telefono (Web Share API); sul computer, o se non c'è, si apre un pannello con
// WhatsApp, Telegram, X, Facebook, LinkedIn, Bluesky, email e "Copia link".
// Tutto è raggiungibile da tastiera (pulsanti e link veri, Esc chiude).
// Struttura del pannello ispirata a "Share Popover" di 21st.dev.

type ShareData = { url: string; title: string; text?: string };

export function toast(message: string) {
  window.dispatchEvent(new CustomEvent("immoderati:toast", { detail: message }));
}

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = value;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

function useNativeShare() {
  const [state, setState] = useState({ available: false, preferred: false });
  useEffect(() => {
    const available = typeof navigator !== "undefined" && typeof navigator.share === "function";
    // Sul telefono il foglio nativo è la via più veloce; sul computer il pannello.
    const preferred = available && window.matchMedia("(pointer: coarse)").matches;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- dipende dal browser, noto solo dopo il montaggio
    setState({ available, preferred });
  }, []);
  return state;
}

async function nativeShare({ url, title, text }: ShareData) {
  try {
    await navigator.share({ url, title, text: text || title });
    return true;
  } catch (e) {
    // L'utente ha chiuso il foglio: non è un errore.
    return (e as DOMException)?.name === "AbortError";
  }
}

function useCopy(url: string) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    const ok = await copyText(url);
    toast(ok ? "Link copiato. Ora puoi incollarlo dove vuoi." : "Non riesco a copiare: tieni premuto sul link e copialo.");
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  }
  return { copied, copy };
}

// `quiet`: cerchio neutro (bordo e icona nel colore del testo), per le barre
// dentro l'articolo; i colori dei social restano nel pannello "Condividi".
function NetworkLink({ network, data, size = "md", showLabel = false, quiet = false }: { network: Network; data: ShareData; size?: "sm" | "md" | "lg"; showLabel?: boolean; quiet?: boolean }) {
  const style = NETWORK_STYLE[network];
  const dim = size === "lg" ? "size-12" : size === "md" ? "size-10" : "size-9";
  const icon = size === "lg" ? "size-5" : "size-[18px]";
  return (
    <a
      href={shareHref(network, data.url, data.title)}
      target={network === "email" ? undefined : "_blank"}
      rel="noopener noreferrer"
      aria-label={showLabel ? undefined : `Condividi su ${style.label}`}
      title={showLabel ? undefined : style.label}
      className="group flex flex-col items-center gap-1.5 rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
    >
      <span
        className={cn(
          "flex items-center justify-center rounded-full transition-transform group-hover:scale-105 group-active:scale-95",
          dim,
          quiet ? "border bg-card text-foreground/80 group-hover:bg-accent group-hover:text-foreground" : style.circle,
        )}
      >
        {network === "email" ? <Mail className={icon} aria-hidden /> : <BrandIcon network={network} className={icon} />}
      </span>
      {showLabel && <span className="text-[11px] font-medium text-muted-foreground">{style.label}</span>}
    </a>
  );
}

// Pannello di condivisione (popover nativo del browser: si chiude con Esc o
// toccando fuori). Sul telefono appare dal basso, sul computer al centro.
function SharePanel({ id, data, panelRef, native }: { id: string; data: ShareData; panelRef: React.RefObject<HTMLDivElement | null>; native: boolean }) {
  const { copied, copy } = useCopy(data.url);
  const titleId = `${id}-titolo`;
  return (
    <div
      ref={panelRef}
      id={id}
      popover="auto"
      role="dialog"
      aria-labelledby={titleId}
      className={cn(
        "m-0 w-full max-w-none border bg-card p-5 text-card-foreground shadow-2xl backdrop:bg-black/40 backdrop:backdrop-blur-[2px]",
        "inset-x-0 top-auto bottom-0 rounded-t-2xl pb-[max(1.25rem,env(safe-area-inset-bottom))]",
        "sm:inset-0 sm:m-auto sm:h-fit sm:max-w-sm sm:rounded-2xl sm:pb-5",
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id={titleId} className="text-base font-semibold">Condividi</h2>
        <button
          type="button"
          popoverTarget={id}
          popoverTargetAction="hide"
          className="flex size-8 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring"
          aria-label="Chiudi"
        >
          <Close className="size-4" aria-hidden />
        </button>
      </div>
      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{data.title}</p>

      <ul className="mt-4 grid grid-cols-4 gap-x-2 gap-y-4" aria-label="Scegli dove condividere">
        {NETWORKS.map((n) => (
          <li key={n} className="flex justify-center">
            <NetworkLink network={n} data={data} size="lg" showLabel />
          </li>
        ))}
        {native && (
          <li className="flex justify-center">
            <button
              type="button"
              onClick={() => nativeShare(data)}
              className="group flex flex-col items-center gap-1.5 rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            >
              <span className="flex size-12 items-center justify-center rounded-full bg-muted ring-1 ring-border transition-transform group-hover:scale-105">
                <Share2 className="size-5" aria-hidden />
              </span>
              <span className="text-[11px] font-medium text-muted-foreground">Altre app</span>
            </button>
          </li>
        )}
      </ul>

      <div className="mt-5 flex items-center gap-2 rounded-xl border bg-muted/50 p-1.5 pl-3">
        <Link2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-sm" title={data.url}>
          {data.url.replace(/^https?:\/\//, "")}
        </span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          {copied ? <Check className="size-4" aria-hidden /> : <Link2 className="size-4" aria-hidden />}
          {copied ? "Copiato" : "Copia link"}
        </button>
      </div>
    </div>
  );
}

// Pulsante "Condividi" compatto, per le schede degli articoli.
export function ShareButton({ url, title, text, className, label = false }: ShareData & { className?: string; label?: boolean }) {
  const id = useId().replace(/:/g, "");
  const panelId = `condividi-${id}`;
  const panelRef = useRef<HTMLDivElement>(null);
  const { available, preferred } = useNativeShare();
  const data = { url, title, text };

  async function onClick() {
    if (preferred && (await nativeShare(data))) return;
    panelRef.current?.showPopover();
  }

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        aria-haspopup="dialog"
        aria-controls={panelId}
        aria-label={label ? undefined : `Condividi: ${title}`}
        className={cn(
          "relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring",
          label ? "h-9 px-3 text-sm font-medium" : "size-9",
          className,
        )}
      >
        <Share2 className="size-4" aria-hidden />
        {label && "Condividi"}
      </button>
      <SharePanel id={panelId} data={data} panelRef={panelRef} native={available} />
    </>
  );
}

// Barra completa, in cima e in fondo all'articolo.
export function ShareBar({ url, title, text, className }: ShareData & { className?: string }) {
  const id = useId().replace(/:/g, "");
  const panelId = `condividi-${id}`;
  const panelRef = useRef<HTMLDivElement>(null);
  const { available } = useNativeShare();
  const { copied, copy } = useCopy(url);
  const data = { url, title, text };

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <button
        type="button"
        onClick={async () => {
          if (available && (await nativeShare(data))) return;
          panelRef.current?.showPopover();
        }}
        aria-haspopup="dialog"
        className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground outline-none transition-colors hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring"
      >
        <Share2 className="size-4" aria-hidden />
        Condividi
      </button>
      <ul className="flex flex-wrap items-center gap-1.5" aria-label="Condividi su">
        {(["whatsapp", "telegram", "x", "facebook", "linkedin"] as Network[]).map((n) => (
          // Sul telefono restano i tre più usati; gli altri sono in "Condividi".
          <li key={n} className={n === "facebook" || n === "linkedin" ? "hidden sm:block" : undefined}>
            <NetworkLink network={n} data={data} size="md" quiet />
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={copy}
        className="inline-flex size-10 items-center justify-center gap-2 rounded-full border bg-card text-sm font-medium outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring sm:w-auto sm:px-4"
      >
        {copied ? <Check className="size-4 text-emerald-600" aria-hidden /> : <Link2 className="size-4" aria-hidden />}
        <span className="sr-only sm:not-sr-only">{copied ? "Copiato" : "Copia link"}</span>
      </button>
      <SharePanel id={panelId} data={data} panelRef={panelRef} native={available} />
    </div>
  );
}

// Barra fissa in basso sul telefono: condividere è sempre a un tocco.
export function FloatingShare({ url, title, text, sources = 0 }: ShareData & { sources?: number }) {
  const { copied, copy } = useCopy(url);
  const { available } = useNativeShare();
  const panelRef = useRef<HTMLDivElement>(null);
  const id = useId().replace(/:/g, "");
  const panelId = `condividi-${id}`;
  const data = { url, title, text };
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/90 px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur md:hidden">
      <div className="mx-auto flex max-w-md items-center gap-2">
        <button
          type="button"
          onClick={async () => {
            if (available && (await nativeShare(data))) return;
            panelRef.current?.showPopover();
          }}
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          <Share2 className="size-4" aria-hidden />
          Condividi
        </button>
        {sources > 0 && (
          // Le fonti a un tocco anche sul telefono.
          <a
            href="#fonti"
            className="inline-flex h-11 items-center rounded-full border bg-card px-3.5 text-sm font-semibold text-brand outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            {sources === 1 ? "1 fonte" : `${sources} fonti`}
          </a>
        )}
        <NetworkLink network="whatsapp" data={data} size="md" />
        <button
          type="button"
          onClick={copy}
          aria-label="Copia link"
          className="flex size-11 items-center justify-center rounded-full border bg-card outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          {copied ? <Check className="size-4 text-emerald-600" aria-hidden /> : <Link2 className="size-4" aria-hidden />}
        </button>
      </div>
      <SharePanel id={panelId} data={data} panelRef={panelRef} native={available} />
    </div>
  );
}

// Avvisi brevi in basso ("Link copiato"), letti anche dagli screen reader.
export function Toaster() {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    function onToast(e: Event) {
      setMessage((e as CustomEvent<string>).detail);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setMessage(null), 2600);
    }
    window.addEventListener("immoderati:toast", onToast);
    return () => {
      window.removeEventListener("immoderati:toast", onToast);
      window.clearTimeout(timer);
    };
  }, []);
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex justify-center px-4 md:bottom-6"
    >
      {message && (
        <div className="flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-lg motion-safe:animate-[toast-in_180ms_ease-out]">
          <Check className="size-4" aria-hidden />
          {message}
        </div>
      )}
    </div>
  );
}
