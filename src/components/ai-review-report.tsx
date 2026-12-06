import { FileWarning, ListChecks, RefreshCw, Sparkles } from "lucide-react";
import { assistedReview } from "@/app/articoli/actions";
import { FormPending } from "@/components/form-pending";
import { GuidelineFindings, GuidelinesVersionLink } from "@/components/guideline-findings";
import { Alert, Card, CardHeader, buttonClass } from "@/components/ui";
import { formatDate } from "@/lib/posts";
import { FIELD_LABELS, type AiReview } from "@/lib/ai/types";

// Riquadro "Revisione assistita" per il revisore. Il report è solo un aiuto:
// non cambia l'articolo e non decide niente.
export function AiReviewReport({
  postId,
  review,
  stale,
  canRun,
  hasGuidelines,
}: {
  postId: number;
  review: AiReview | null;
  stale: boolean;
  canRun: boolean;
  hasGuidelines: boolean;
}) {
  return (
    <Card id="revisione-assistita">
      <CardHeader
        icon={<Sparkles />}
        title="Revisione assistita"
        description="L'IA rilegge l'articolo con la linea editoriale e ti segnala regole non rispettate, punti da verificare e fonti deboli. Non cambia niente e non decide: decidi tu."
      />
      <div className="flex flex-col gap-4 p-5">
        {!review ? (
          <Alert tone="info">
            {canRun
              ? "Clicca \"Avvia revisione assistita\" per avere il report. Ci vuole fino a un minuto."
              : "Nessuna revisione assistita per questo articolo."}
          </Alert>
        ) : review.status === "unavailable" ? (
          <Alert tone="warning" title="Revisione assistita non attiva">
            Il servizio IA non è acceso. Puoi revisionare a mano come sempre.
          </Alert>
        ) : review.status === "error" ? (
          <Alert tone="warning" title="Il servizio IA non ha risposto">
            Riprova tra un minuto con &quot;Rifai la revisione assistita&quot;.
          </Alert>
        ) : (
          <ReviewBody review={review} />
        )}

        {review && stale && (
          <Alert tone="info">Il testo è cambiato dopo questo report: rifallo per avere quello aggiornato.</Alert>
        )}
        {!hasGuidelines && canRun && (
          <p className="text-sm text-muted-foreground">
            Non c&apos;è ancora una linea editoriale: il report controlla solo i punti da verificare e le fonti.
          </p>
        )}

        {canRun && (
          <form action={assistedReview} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="id" value={postId} />
            <button className={buttonClass(review ? "secondary" : "primary", "sm")}>
              {review ? <RefreshCw aria-hidden /> : <Sparkles aria-hidden />}
              {review ? "Rifai la revisione assistita" : "Avvia revisione assistita"}
            </button>
            <FormPending text="L'IA sta rileggendo l'articolo… può volerci fino a un minuto." />
          </form>
        )}

        {review && (
          <p className="text-xs text-muted-foreground">
            Report del {formatDate(review.created_at)}
            {review.model && ` · ${review.model}`}
            {review.guidelines_version_id ? (
              <>
                {" · "}
                <GuidelinesVersionLink id={review.guidelines_version_id} />
              </>
            ) : (
              " · senza linea editoriale"
            )}
          </p>
        )}
      </div>
    </Card>
  );
}

function ReviewBody({ review }: { review: AiReview }) {
  const nothing = !review.violations.length && !review.to_verify.length && !review.weak_sources.length;
  return (
    <>
      {review.summary && <p className="text-sm">{review.summary}</p>}
      {nothing && <Alert tone="success">Nessun problema segnalato. Leggi comunque l&apos;articolo: decidi tu.</Alert>}

      <GuidelineFindings
        findings={review.violations}
        title="Regole della linea editoriale non rispettate"
        versionId={review.guidelines_version_id}
      />

      {review.to_verify.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <ListChecks className="size-4" aria-hidden />
            Da verificare ({review.to_verify.length})
          </h3>
          <ul className="flex flex-col gap-2">
            {review.to_verify.map((v) => (
              <li key={v.id} className="rounded-md border px-3 py-2 text-sm">
                <span className="text-xs text-muted-foreground">{FIELD_LABELS[v.campo]}</span>
                <p className="mt-1 font-serif italic">“{v.frase}”</p>
                {v.motivo && <p className="mt-1 text-muted-foreground">{v.motivo}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {review.weak_sources.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <FileWarning className="size-4" aria-hidden />
            Fonti deboli ({review.weak_sources.length})
          </h3>
          <p className="text-sm text-muted-foreground">
            L&apos;IA non apre i link: giudica solo da come è scritta la fonte. Aprila tu per controllare.
          </p>
          <ul className="flex flex-col gap-2">
            {review.weak_sources.map((w) => (
              <li key={w.id} className="rounded-md border px-3 py-2 text-sm">
                <span className="text-xs text-muted-foreground">{FIELD_LABELS[w.campo]}</span>
                <p className="mt-1 font-serif italic">“{w.frase}”</p>
                {w.fonte && (
                  <p className="mt-1 break-all">
                    <span className="font-medium">Fonte citata: </span>
                    {w.fonte}
                  </p>
                )}
                {w.motivo && <p className="mt-1 text-muted-foreground">{w.motivo}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
