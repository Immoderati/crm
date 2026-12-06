import Link from "next/link";
import { Ban, Flag, Link2, RefreshCw } from "lucide-react";
import { checkSourceLinks } from "@/app/articoli/actions";
import { FormPending } from "@/components/form-pending";
import { Alert, Card, CardHeader, Pill, buttonClass } from "@/components/ui";
import { formatDate } from "@/lib/posts";
import { LEVEL_LABELS, hostMatches, normalizeHost, type ListedHit } from "@/lib/sources/domains";
import { LINK_STATUS_LABELS, type LinkResult, type LinkStatus } from "@/lib/sources/link-check";
import type { LinkCheck } from "@/lib/sources/server";
import { cn } from "@/lib/utils";

const STATUS_CLASS: Record<LinkStatus, string> = {
  ok: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200",
  broken: "border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200",
  unreachable: "border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200",
  uncertain: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200",
  refused: "",
};

// Avviso in cima all'articolo: fonti bloccate o da segnalare (elenco
// dell'amministratore). Ben visibile ad autore e revisore.
export function ListedSourcesAlert({ hits, mode }: { hits: ListedHit[]; mode: "author" | "reviewer" }) {
  const blocked = hits.filter((h) => h.level === "blocca");
  const flagged = hits.filter((h) => h.level === "segnala");
  return (
    <>
      {blocked.length > 0 && (
        <Alert
          tone="error"
          title={
            mode === "author"
              ? "Fonte bloccata dalla redazione: l'articolo non può andare in revisione"
              : "Fonte bloccata dalla redazione: l'articolo non può essere pubblicato"
          }
        >
          <HitList hits={blocked} />
          <p className="mt-2">
            {mode === "author"
              ? "Togli il link e usa un'altra fonte, poi clicca \"Manda in revisione\"."
              : "Rimandalo all'autore chiedendo di sostituire la fonte."}
          </p>
        </Alert>
      )}
      {flagged.length > 0 && (
        <Alert tone="warning" title="Fonte da segnalare: la redazione chiede attenzione">
          <HitList hits={flagged} />
          <p className="mt-2">
            {mode === "author"
              ? "L'articolo può andare in revisione, ma se puoi usa una fonte più solida. Il revisore vedrà questo avviso."
              : "L'articolo può essere pubblicato: valuta tu se la fonte basta."}
          </p>
        </Alert>
      )}
    </>
  );
}

function HitList({ hits }: { hits: ListedHit[] }) {
  return (
    <ul className="flex flex-col gap-1.5">
      {hits.map((h) => (
        <li key={h.domain}>
          <span className="font-semibold">{h.domain}</span>: {h.reason}
          <span className="block break-all text-xs opacity-80">{h.urls.join(" · ")}</span>
        </li>
      ))}
    </ul>
  );
}

// Riquadro "Fonti": elenco dei link con l'esito del controllo e l'eventuale
// segnalazione dell'elenco fonti. In modalità autore sta DENTRO il modulo
// dell'editor (il pulsante salva anche il testo).
export function SourceCheck({
  postId,
  hits,
  check,
  stale,
  mode,
  canRun,
}: {
  postId: number;
  hits: ListedHit[];
  check: LinkCheck | null;
  stale: boolean;
  mode: "author" | "reviewer";
  canRun: boolean;
}) {
  const results = check?.results ?? [];
  const bad = results.filter((r) => r.status === "broken" || r.status === "unreachable").length;
  const button = (
    <button
      formAction={mode === "author" ? checkSourceLinks : undefined}
      className={buttonClass("secondary", "sm")}
    >
      <RefreshCw aria-hidden />
      Controlla i link
    </button>
  );
  return (
    <Card id="fonti">
      <CardHeader
        icon={<Link2 />}
        title="Fonti"
        description={
          <>
            Controllo automatico dei link (senza IA): esistono e rispondono? Le fonti nell&apos;
            <Link href="/fonti" className="underline underline-offset-2 hover:text-foreground">
              elenco della redazione
            </Link>{" "}
            sono segnate.
          </>
        }
        actions={canRun && mode === "author" ? button : undefined}
      />
      <div className="flex flex-col gap-3 p-5">
        {!check ? (
          <Alert tone="info">
            {canRun
              ? mode === "author"
                ? "I link si controllano da soli quando clicchi \"Manda in revisione\" o \"Controlla ora\". Puoi farlo anche con \"Controlla i link\"."
                : "Clicca \"Controlla i link\" per sapere se i link delle fonti funzionano."
              : "I link di questo articolo non sono ancora stati controllati."}
          </Alert>
        ) : !results.length ? (
          <Alert tone="info">Nel testo non ci sono link. Le fonti scritte a parole (es. &quot;secondo l&apos;Istat&quot;) le controlla il primo filtro.</Alert>
        ) : (
          <>
            {bad > 0 ? (
              <Alert tone="warning" title={bad === 1 ? "1 link non funziona" : `${bad} link non funzionano`}>
                {mode === "author"
                  ? "Aprili e sostituiscili con un link che funziona (o con una copia archiviata). Non fermano l'invio, ma il revisore li vede."
                  : "Il lettore non potrà verificare queste fonti: chiedi all'autore di sistemarle."}
              </Alert>
            ) : (
              <Alert tone="success">Tutti i link rispondono. Quelli da aprire a mano sono segnati.</Alert>
            )}
            <ul className="flex flex-col divide-y rounded-md border">
              {results.map((r, i) => (
                <LinkRow key={`${r.url}-${i}`} r={r} hits={hits} />
              ))}
            </ul>
          </>
        )}
        {check && stale && (
          <Alert tone="info">Il testo è cambiato dopo questo controllo: i link verranno ricontrollati.</Alert>
        )}
        {canRun && mode === "reviewer" && (
          <form action={checkSourceLinks} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="id" value={postId} />
            {button}
            <FormPending text="Controllo dei link… può volerci fino a 20 secondi." />
          </form>
        )}
        {check && <p className="text-xs text-muted-foreground">Ultimo controllo dei link: {formatDate(check.created_at)}</p>}
      </div>
    </Card>
  );
}

function LinkRow({ r, hits }: { r: LinkResult; hits: ListedHit[] }) {
  let host = r.host;
  try {
    host = normalizeHost(new URL(r.url).hostname);
  } catch {}
  const listed = hits.find((h) => hostMatches(host, h.domain));
  return (
    <li className="flex flex-col gap-1 px-3 py-2 text-sm">
      <span className="flex flex-wrap items-center gap-2">
        <Pill className={cn(STATUS_CLASS[r.status])}>{LINK_STATUS_LABELS[r.status]}</Pill>
        {listed && (
          <Pill
            className={cn(
              listed.level === "blocca"
                ? STATUS_CLASS.broken
                : STATUS_CLASS.uncertain,
            )}
          >
            {listed.level === "blocca" ? <Ban className="size-3" aria-hidden /> : <Flag className="size-3" aria-hidden />}
            {LEVEL_LABELS[listed.level]}
          </Pill>
        )}
        <a
          href={r.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="min-w-0 break-all underline underline-offset-2"
        >
          {r.url}
        </a>
      </span>
      {r.detail && <span className="text-muted-foreground">{r.detail}</span>}
      {r.final_url && r.status === "ok" && (
        <span className="break-all text-xs text-muted-foreground">Porta a: {r.final_url}</span>
      )}
    </li>
  );
}
