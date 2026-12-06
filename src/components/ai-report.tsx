import { Bot, Check, FileSearch, RefreshCw, Send, Wand2, X } from "lucide-react";
import { applyAccepted, checkWithAi, submitWithoutAi } from "@/app/articoli/actions";
import { Alert, Card, CardHeader, Pill, buttonClass } from "@/components/ui";
import { formatDate } from "@/lib/posts";
import { STANDARD } from "@/lib/ai/standards";
import {
  FIELD_LABELS,
  KIND_LABELS,
  type AiCheck,
  type AiDecision,
  type AiSourceGap,
  type AiSuggestion,
} from "@/lib/ai/types";
import { cn } from "@/lib/utils";

const DECISION_LABELS: Record<AiDecision, string> = {
  accepted: "Accettata",
  rejected: "Rifiutata dall'autore",
  applied: "Applicata",
  not_found: "Non applicata: il testo era cambiato",
};

// Riquadro "Primo filtro" sotto l'editor (autore) o sotto l'articolo (revisore).
// In modalità autore sta DENTRO il modulo dell'editor: i pulsanti salvano
// anche il testo e le scelte Accetta/Rifiuta.
export function AiReport({
  check,
  mode,
  stale,
}: {
  check: AiCheck | null;
  mode: "author" | "reviewer";
  stale: boolean;
}) {
  const author = mode === "author";
  return (
    <Card>
      <CardHeader
        icon={<Bot />}
        title="Primo filtro"
        description={
          author
            ? "Un controllo automatico di ortografia, sintassi e fonti. Propone, non decide: sei tu a scegliere cosa cambiare. L'ultima parola è sempre del revisore."
            : "Il controllo automatico fatto prima dell'invio. Non decide niente: decidi tu."
        }
        actions={
          author ? (
            <button formAction={checkWithAi} className={buttonClass("secondary", "sm")}>
              <RefreshCw aria-hidden />
              Controlla ora
            </button>
          ) : undefined
        }
      />
      <div className="flex flex-col gap-4 p-5">
        {check && <input type="hidden" name="ai_check_id" value={check.id} />}
        <Verdict check={check} author={author} stale={stale} />
        {check && (check.verdict === "pass" || check.verdict === "fail") && (
          <>
            {check.summary && <p className="text-sm text-muted-foreground">{check.summary}</p>}
            <SourceGaps gaps={check.source_gaps} author={author} />
            <Suggestions check={check} author={author && !stale} />
          </>
        )}
        {check && (
          <p className="text-xs text-muted-foreground">
            Ultimo controllo: {formatDate(check.created_at)}
            {check.model && ` · ${check.model}`}
          </p>
        )}
      </div>
    </Card>
  );
}

function Verdict({ check, author, stale }: { check: AiCheck | null; author: boolean; stale: boolean }) {
  if (!check) {
    return author ? (
      <Alert tone="info">
        Il controllo parte da solo quando clicchi &quot;Manda in revisione&quot;. Puoi farlo anche prima con &quot;Controlla ora&quot;.
      </Alert>
    ) : (
      <Alert tone="info">Nessun controllo automatico per questo articolo.</Alert>
    );
  }

  const staleNote =
    author && stale ? (
      <Alert tone="info">
        Hai cambiato il testo dopo questo controllo. Verrà rifatto quando clicchi &quot;Manda in revisione&quot; (o &quot;Controlla ora&quot;).
      </Alert>
    ) : null;

  switch (check.verdict) {
    case "pass":
      return (
        <>
          <Alert tone="success" title="Controllo superato">
            {author ? "L'articolo rispetta gli standard della redazione." : "L'articolo rispettava gli standard della redazione quando è stato mandato."}
          </Alert>
          {staleNote}
        </>
      );
    case "fail":
      return (
        <>
          <Alert tone="error" title={author ? "Da sistemare prima della revisione" : "Controllo non superato"}>
            <ul className="list-disc pl-4">
              {check.blocking_reasons.map((r, i) => (
                <li key={i}>{r.text}</li>
              ))}
            </ul>
          </Alert>
          {staleNote}
        </>
      );
    case "unavailable":
      return (
        <Alert tone="warning" title="Controllo IA non attivo">
          {author
            ? STANDARD.inviaSeIaNonDisponibile
              ? "Il controllo automatico non è ancora acceso. Puoi mandare l'articolo in revisione lo stesso: il revisore lo vedrà."
              : "Il controllo automatico non è acceso e senza controllo l'articolo non può partire. Avvisa l'amministratore."
            : "L'articolo è stato mandato senza controllo automatico (il controllo non era attivo)."}
        </Alert>
      );
    default:
      return (
        <Alert tone="warning" title="Il controllo automatico non ha risposto">
          {author ? (
            <span className="flex flex-col gap-3">
              <span>
                {check.blocking_reasons[0]?.text ?? "Errore del servizio IA."} Riprova tra un minuto con &quot;Manda in revisione&quot;.
                {STANDARD.inviaSeIaNonDisponibile && " Se non funziona ancora, puoi mandarlo senza controllo: il revisore lo vedrà."}
              </span>
              {STANDARD.inviaSeIaNonDisponibile && !stale && (
                <span>
                  <button formAction={submitWithoutAi} className={buttonClass("secondary", "sm")}>
                    <Send aria-hidden />
                    Manda senza controllo
                  </button>
                </span>
              )}
            </span>
          ) : (
            "L'autore l'ha mandato senza controllo automatico perché il servizio IA non rispondeva."
          )}
        </Alert>
      );
  }
}

function SourceGaps({ gaps, author }: { gaps: AiSourceGap[]; author: boolean }) {
  if (!gaps.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <FileSearch className="size-4" aria-hidden />
        {author ? "Fonti da aggiungere" : "Fonti segnalate"} ({gaps.length})
      </h3>
      {author && (
        <p className="text-sm text-muted-foreground">
          Aggiungi tu la fonte nel testo: un link, oppure chi lo dice (es. &quot;secondo l&apos;Istat&quot;). L&apos;IA non inserisce fonti.
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {gaps.map((g) => (
          <li key={g.id} className="rounded-md border px-3 py-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Pill
                className={cn(
                  g.gravita === "bloccante" &&
                    "border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200",
                )}
              >
                {g.gravita === "bloccante" ? "Obbligatoria" : "Consigliata"}
              </Pill>
              <span className="text-xs text-muted-foreground">{FIELD_LABELS[g.campo]}</span>
            </div>
            <p className="mt-1.5 font-serif italic">“{g.frase}”</p>
            {g.motivo && <p className="mt-1 text-muted-foreground">{g.motivo}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Suggestions({ check, author }: { check: AiCheck; author: boolean }) {
  const list = check.suggestions;
  if (!list.length) return null;
  const pending = list.filter((s) => !["applied", "not_found"].includes(check.decisions[s.id] ?? ""));
  return (
    <section className="flex flex-col gap-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Wand2 className="size-4" aria-hidden />
        Correzioni proposte ({list.length})
      </h3>
      {author && pending.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Per ogni correzione scegli &quot;Accetta&quot; o &quot;Rifiuta&quot;, poi clicca &quot;Applica accettate&quot;. Le correzioni rifiutate non verranno riproposte.
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {list.map((s) => (
          <SuggestionRow key={s.id} s={s} checkId={check.id} decision={check.decisions[s.id]} author={author} />
        ))}
      </ul>
      {author && pending.length > 0 && (
        <div>
          <button formAction={applyAccepted} className={buttonClass("primary", "sm")}>
            <Check aria-hidden />
            Applica accettate
          </button>
        </div>
      )}
    </section>
  );
}

function SuggestionRow({
  s,
  checkId,
  decision,
  author,
}: {
  s: AiSuggestion;
  checkId: number;
  decision: AiDecision | undefined;
  author: boolean;
}) {
  const done = decision === "applied" || decision === "not_found";
  const name = `ai_${checkId}_${s.id}`;
  return (
    <li className={cn("rounded-md border px-3 py-2.5 text-sm", done && "opacity-70")}>
      <div className="flex flex-wrap items-center gap-2">
        <Pill
          className={cn(
            s.gravita === "errore" &&
              "border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200",
          )}
        >
          {s.gravita === "errore" ? "Errore" : "Consiglio"} · {KIND_LABELS[s.tipo]}
        </Pill>
        <span className="text-xs text-muted-foreground">{FIELD_LABELS[s.campo]}</span>
        {decision && (!author || done) && <Pill>{DECISION_LABELS[decision]}</Pill>}
      </div>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <del className="rounded bg-red-100 px-1 text-red-900 dark:bg-red-950/60 dark:text-red-200">{s.originale}</del>
        <span aria-hidden className="text-muted-foreground">→</span>
        <ins className="rounded bg-emerald-100 px-1 no-underline text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200">
          {s.proposta}
        </ins>
      </p>
      {s.motivo && <p className="mt-1 text-muted-foreground">{s.motivo}</p>}
      <p className="mt-1 text-xs text-muted-foreground">Dove: {s.contesto}</p>
      {author && !done && (
        <div className="mt-2 flex gap-2" role="radiogroup" aria-label="Scelta sulla correzione">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50 has-[:checked]:text-emerald-900 dark:has-[:checked]:bg-emerald-950/50 dark:has-[:checked]:text-emerald-200">
            <input type="radio" name={name} value="accepted" defaultChecked={decision === "accepted"} className="sr-only" />
            <Check className="size-3.5" aria-hidden />
            Accetta
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:checked]:border-zinc-500 has-[:checked]:bg-zinc-100 dark:has-[:checked]:bg-zinc-800">
            <input type="radio" name={name} value="rejected" defaultChecked={decision === "rejected"} className="sr-only" />
            <X className="size-3.5" aria-hidden />
            Rifiuta
          </label>
        </div>
      )}
    </li>
  );
}
