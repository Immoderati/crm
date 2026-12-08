"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Loader2, Mic, Square, Undo2, X } from "lucide-react";
import { Alert, buttonClass } from "@/components/ui";
import { cn } from "@/lib/utils";

// Dettatura: l'autore parla, il testo trascritto finisce nel campo "Testo"
// dove c'era il cursore (o in fondo). L'audio non viene salvato.

export const MAX_SECONDS = 180; // 3 minuti per registrazione
const WAV_RATE = 16_000;
const WAV_CHUNK_SECONDS = 60; // ~1,9 MB per pezzo: sotto il limite di Vercel
const MAX_UPLOAD = 4 * 1024 * 1024;

type Phase = "idle" | "asking" | "recording" | "transcribing";
type Notice = { tone: "error" | "warning" | "success"; text: string; undo?: string };

const noop = () => () => {};
function supportedNow() {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext &&
    typeof window.MediaRecorder !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

// Formati che Mistral legge direttamente. Se il browser non ne ha nessuno
// (es. vecchi Safari, che registrano solo in MP4) convertiamo in WAV.
function pickMime() {
  const list = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/ogg"];
  return list.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
}

function mmss(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function micError(e: unknown) {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Il browser non ha il permesso di usare il microfono. Consentilo (di solito dall'icona del lucchetto accanto all'indirizzo, o dalle impostazioni del telefono) e riprova.";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") return "Non trovo nessun microfono collegato.";
  if (name === "NotReadableError") return "Il microfono è occupato da un'altra app. Chiudila e riprova.";
  return "Non riesco ad accendere il microfono. Riprova.";
}

// Converte la registrazione in WAV mono a 16 kHz, a pezzi da 60 secondi.
async function toWavChunks(blob: Blob): Promise<Blob[]> {
  const Ctx =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) throw new Error("no AudioContext");
  const ctx = new Ctx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  } finally {
    void ctx.close();
  }
  const length = Math.ceil(decoded.duration * WAV_RATE);
  const offline = new OfflineAudioContext(1, Math.max(1, length), WAV_RATE);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start();
  const pcm = (await offline.startRendering()).getChannelData(0);

  const chunks: Blob[] = [];
  const step = WAV_CHUNK_SECONDS * WAV_RATE;
  for (let start = 0; start < pcm.length; start += step) {
    chunks.push(encodeWav(pcm.subarray(start, Math.min(pcm.length, start + step))));
  }
  return chunks;
}

function encodeWav(samples: Float32Array) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  w(8, "WAVE");
  w(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, WAV_RATE, true);
  v.setUint32(28, WAV_RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}

async function transcribe(chunk: Blob, signal: AbortSignal) {
  const body = new FormData();
  body.append("file", chunk, "dettatura");
  let res: Response;
  try {
    res = await fetch("/api/trascrivi", { method: "POST", body, signal });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new Error("Connessione assente o troppo lenta. Controlla internet e riprova.");
  }
  const data = (await res.json().catch(() => null)) as { text?: string; error?: string } | null;
  if (!data) throw new Error("La sessione è scaduta: ricarica la pagina e accedi di nuovo.");
  if (!res.ok || typeof data.text !== "string") throw new Error(data.error ?? "La trascrizione non è riuscita. Riprova.");
  return data.text;
}

// Inserisce il testo dove c'era il cursore, con gli spazi giusti.
function insertAt(value: string, start: number, end: number, text: string) {
  const before = value.slice(0, start);
  const after = value.slice(end);
  const pre = before && !/\s$/.test(before) ? " " : "";
  const post = after && !/^\s/.test(after) ? " " : "";
  const inserted = pre + text + post;
  return { value: before + inserted + after, caret: before.length + inserted.length - post.length };
}

export function DictationField({
  name,
  defaultValue,
  enabled,
  className,
  rows,
  extra,
  hint,
}: {
  name: string;
  defaultValue?: string;
  enabled: boolean;
  className?: string;
  rows?: number;
  // Altri pulsanti accanto a "Detta" (es. "Trasforma in articolo").
  extra?: ReactNode;
  // Frase in più sotto il campo.
  hint?: ReactNode;
}) {
  const supported = useSyncExternalStore(noop, supportedNow, () => true);
  const area = useRef<HTMLTextAreaElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const parts = useRef<Blob[]>([]);
  const cursor = useRef<{ start: number; end: number } | null>(null);
  const discard = useRef(false);
  const abort = useRef<AbortController | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);

  // Il tempo e lo stop automatico allo scadere dei 3 minuti.
  useEffect(() => {
    if (phase !== "recording") return;
    const startedAt = Date.now();
    const t = setInterval(() => {
      const s = Math.floor((Date.now() - startedAt) / 1000);
      setSeconds(s);
      if (s >= MAX_SECONDS && recorder.current?.state === "recording") recorder.current.stop();
    }, 250);
    return () => clearInterval(t);
  }, [phase]);

  // Se si lascia la pagina, spegni il microfono.
  useEffect(
    () => () => {
      discard.current = true;
      abort.current?.abort();
      stream.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  function rememberCursor() {
    const el = area.current;
    if (!el) return;
    const focused = document.activeElement === el;
    const start = el.selectionStart ?? el.value.length;
    // Se l'autore non ha mai cliccato nel testo, si scrive in fondo.
    cursor.current = focused || start > 0 ? { start, end: el.selectionEnd ?? start } : null;
  }

  async function start() {
    setNotice(null);
    rememberCursor();
    setPhase("asking");
    let s: MediaStream;
    try {
      s = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
      });
    } catch (e) {
      setPhase("idle");
      setNotice({ tone: "error", text: micError(e) });
      return;
    }
    stream.current = s;
    const mimeType = pickMime();
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(s, { ...(mimeType && { mimeType }), audioBitsPerSecond: 32_000 });
    } catch {
      s.getTracks().forEach((t) => t.stop());
      setPhase("idle");
      setNotice({ tone: "error", text: "Questo browser non riesce a registrare. Prova con Chrome, Firefox o Safari aggiornati." });
      return;
    }
    parts.current = [];
    discard.current = false;
    rec.ondataavailable = (e) => {
      if (e.data.size) parts.current.push(e.data);
    };
    rec.onstop = () => {
      s.getTracks().forEach((t) => t.stop());
      stream.current = null;
      recorder.current = null;
      if (discard.current) {
        setPhase("idle");
        return;
      }
      void finish(new Blob(parts.current, { type: rec.mimeType || mimeType }));
    };
    recorder.current = rec;
    setSeconds(0);
    rec.start(1000);
    setPhase("recording");
  }

  function stop(cancel = false) {
    discard.current = cancel;
    if (recorder.current?.state === "recording") recorder.current.stop();
    if (cancel) setNotice(null);
  }

  async function finish(blob: Blob) {
    if (blob.size < 1000) {
      setPhase("idle");
      setNotice({ tone: "warning", text: "Non ho sentito niente: la registrazione è troppo corta. Riprova." });
      return;
    }
    setPhase("transcribing");
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      const type = blob.type.split(";")[0];
      const direct = (type === "audio/webm" || type === "audio/ogg" || type === "video/webm") && blob.size <= MAX_UPLOAD;
      let chunks: Blob[];
      if (direct) {
        chunks = [blob];
      } else {
        try {
          chunks = await toWavChunks(blob);
        } catch {
          throw new Error("Non riesco a leggere la registrazione di questo browser. Prova con Chrome, Firefox o Safari aggiornati.");
        }
      }
      const texts: string[] = [];
      for (const c of chunks) texts.push(await transcribe(c, ctrl.signal));
      const text = texts.join(" ").replace(/\s+/g, " ").trim();
      if (!text) {
        setNotice({ tone: "warning", text: "Non ho riconosciuto parole. Parla più vicino al microfono e riprova." });
        return;
      }
      const el = area.current;
      if (!el) return;
      const before = el.value;
      const at = cursor.current ?? { start: before.length, end: before.length };
      const { value, caret } = insertAt(before, Math.min(at.start, before.length), Math.min(at.end, before.length), text);
      el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.focus();
      el.setSelectionRange(caret, caret);
      cursor.current = { start: caret, end: caret };
      setNotice({
        tone: "success",
        text: "Testo aggiunto. Rileggilo e correggilo, poi clicca \"Salva bozza\": finché non salvi non è registrato.",
        undo: before,
      });
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setNotice({ tone: "error", text: e instanceof Error ? e.message : "La trascrizione non è riuscita. Riprova." });
    } finally {
      abort.current = null;
      setPhase("idle");
    }
  }

  function undo() {
    const el = area.current;
    if (!el || notice?.undo === undefined) return;
    el.value = notice.undo;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    setNotice(null);
  }

  const left = MAX_SECONDS - seconds;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <label htmlFor={`${name}-field`} className="text-sm font-medium">
          Testo
        </label>
        <div className="flex flex-wrap items-center gap-2">
          {phase === "recording" ? (
            <>
              <span role="status" className="flex items-center gap-2 text-sm tabular-nums">
                <span className="relative flex size-2.5">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-500 opacity-75" />
                  <span className="relative inline-flex size-2.5 rounded-full bg-red-600" />
                </span>
                Sto ascoltando… {mmss(seconds)}
                {left <= 30 && <span className="text-muted-foreground">(ancora {left} s)</span>}
              </span>
              <button type="button" onClick={() => stop(true)} className={buttonClass("ghost", "sm")}>
                <X aria-hidden />
                Annulla
              </button>
              <button type="button" onClick={() => stop()} className={buttonClass("primary", "sm", "bg-red-600 hover:bg-red-700")}>
                <Square aria-hidden />
                Fine
              </button>
            </>
          ) : phase === "transcribing" ? (
            <span role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Sto scrivendo quello che hai detto…
            </span>
          ) : (
            <>
            <button
              type="button"
              onClick={start}
              disabled={!enabled || !supported || phase === "asking"}
              className={buttonClass("secondary", "sm")}
              title={!enabled ? "La dettatura non è attiva" : !supported ? "Questo browser non permette di registrare" : undefined}
            >
              {phase === "asking" ? <Loader2 className="animate-spin" aria-hidden /> : <Mic aria-hidden />}
              Detta
            </button>
            {extra}
            </>
          )}
        </div>
      </div>
      <textarea
        ref={area}
        id={`${name}-field`}
        name={name}
        defaultValue={defaultValue}
        rows={rows}
        readOnly={phase === "transcribing"}
        className={cn(
          "w-full rounded-md border border-input bg-card px-3 py-2 text-base leading-relaxed text-foreground shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground/70 focus-visible:border-brand focus-visible:ring-[3px] focus-visible:ring-ring md:text-sm",
          phase === "recording" && "border-red-400",
          className,
        )}
      />
      <span className="text-xs text-muted-foreground">
        Per un nuovo paragrafo lascia una riga vuota.{" "}
        {!enabled
          ? "La dettatura non è attiva."
          : !supported
            ? "Questo browser non permette la dettatura."
            : `Con "Detta" puoi parlare invece di scrivere (massimo ${MAX_SECONDS / 60} minuti per volta).`}
        {hint && <> {hint}</>}
      </span>
      {notice && (
        <div aria-live="polite">
          <Alert tone={notice.tone}>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span>{notice.text}</span>
              {notice.undo !== undefined && (
                <button type="button" onClick={undo} className={buttonClass("ghost", "sm")}>
                  <Undo2 aria-hidden />
                  Togli il testo dettato
                </button>
              )}
            </span>
          </Alert>
        </div>
      )}
    </div>
  );
}
