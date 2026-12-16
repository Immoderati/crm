import { Newspaper } from "lucide-react";
import { Alert, Card, CardHeader } from "@/components/ui";

export type DailyInfo = {
  day: string;
  topic: string;
  reason: string;
  trends: string[];
  sources: { source: string; title: string; url: string; read: string; cited: boolean }[];
  warnings: string[];
};

// Riquadro per il revisore: articolo scritto dall'IA nel flusso quotidiano.
// Dice perché è stato scelto il tema, quali fonti ha letto e cosa controllare.
export function DailyArticleBox({ info }: { info: DailyInfo }) {
  return (
    <Card className="border-indigo-200 dark:border-indigo-900/60">
      <CardHeader
        icon={<Newspaper />}
        title="Articolo del giorno scritto dall'IA"
        description="La Redazione IA ha scelto il tema e scritto l'articolo solo dalle fonti qui sotto. Verifica i fatti e valuta con attenzione la parte di opinione prima di approvare."
      />
      <div className="flex flex-col gap-4 p-5 text-sm">
        <div>
          <p className="font-medium">Tema: {info.topic}</p>
          <p className="mt-1 text-muted-foreground">{info.reason}</p>
          {info.trends.length > 0 && (
            <p className="mt-1 text-muted-foreground">Trend di Google collegati: {info.trends.join(", ")}.</p>
          )}
        </div>
        {info.warnings.length > 0 && (
          <Alert tone="warning">
            <p className="font-medium">Da controllare (non trovati nelle fonti lette):</p>
            <ul className="mt-1 list-disc pl-5">
              {info.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </Alert>
        )}
        <div>
          <p className="font-medium">Fonti lette</p>
          <ul className="mt-1 flex flex-col gap-1">
            {info.sources.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                  {s.source}: {s.title}
                </a>{" "}
                <span className="text-muted-foreground">
                  ({s.read}
                  {s.cited ? "" : ", non citata nel testo"})
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  );
}
