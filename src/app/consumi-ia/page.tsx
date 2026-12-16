import { Suspense } from "react";
import { Gauge, ListChecks, Save, Tags, Trash2, Users } from "lucide-react";
import {
  AppShell,
  ErrorBox,
  NoticeBox,
  NotAllowed,
  ShellFallback,
} from "@/components/app-shell";
import { Alert, Card, CardHeader, Field, Input, Pill, buttonClass } from "@/components/ui";
import { getCurrentUser, isAdmin } from "@/lib/auth";
import { mistralModel, mistralReviewModel, mistralSttModel, mistralTransformModel } from "@/lib/ai/mistral";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { deletePrice, saveLimits, savePrice } from "./actions";

type Settings = {
  daily_checks: number;
  daily_reviews: number;
  daily_transforms: number;
  daily_dictation_minutes: number;
  monthly_cap_eur: number;
  updated_at: string;
};
type Price = { model: string; input_eur: number; output_eur: number; audio_minute_eur: number };
type PerUser = {
  user_id: string | null;
  name: string;
  checks: number;
  reviews: number;
  dictation_minutes: number;
  checks_today: number;
  reviews_today: number;
  dictation_minutes_today: number;
  tokens: number;
  blocked: number;
  cost_eur: number;
};
type Latest = {
  id: number;
  created_at: string;
  feature: "controllo" | "revisione" | "dettatura" | "trasformazione" | "articolo_giornaliero";
  status: "started" | "ok" | "error" | "blocked";
  model: string;
  post_id: number | null;
  input_tokens: number;
  output_tokens: number;
  audio_seconds: number;
  cost_eur: number;
  note: string;
  name: string;
};
type Report = {
  month_cost: number;
  day_cost: number;
  month_calls: number;
  month_blocked: number;
  month_errors: number;
  by_feature: Partial<Record<Latest["feature"], { calls: number; cost_eur: number }>>;
  per_user: PerUser[];
  latest: Latest[];
};

const FEATURES: Record<Latest["feature"], string> = {
  controllo: "Primo filtro",
  revisione: "Revisione assistita",
  dettatura: "Dettatura",
  trasformazione: "Trasforma in articolo",
  articolo_giornaliero: "Articolo del giorno",
};
const STATUS: Record<Latest["status"], { label: string; className: string }> = {
  ok: { label: "Fatto", className: "" },
  started: { label: "In corso", className: "" },
  error: {
    label: "Errore",
    className: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200",
  },
  blocked: {
    label: "Bloccato",
    className: "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200",
  },
};

const euro = (n: number, digits = 2) =>
  new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Number(n) || 0);
const int = (n: number) => new Intl.NumberFormat("it-IT").format(Number(n) || 0);
const dec = (n: number) => new Intl.NumberFormat("it-IT", { maximumFractionDigits: 4 }).format(Number(n) || 0);
const decInput = (n: number) =>
  new Intl.NumberFormat("it-IT", { maximumFractionDigits: 4, useGrouping: false }).format(Number(n) || 0);
const when = (iso: string) =>
  new Intl.DateTimeFormat("it-IT", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Rome" }).format(new Date(iso));

export default function ConsumiPage({ searchParams }: PageProps<"/consumi-ia">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Consumi searchParams={searchParams} />
    </Suspense>
  );
}

async function Consumi({ searchParams }: { searchParams: PageProps<"/consumi-ia">["searchParams"] }) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const pick = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : undefined);
  const shell = { user, active: "consumi" as const, title: "Consumi IA" };

  if (!isAdmin(user)) {
    return <AppShell {...shell}><NotAllowed text="Solo un amministratore vede questa pagina." /></AppShell>;
  }

  const supabase = await createClient();
  const [{ data: reportData, error }, { data: settingsData }, { data: pricesData }] = await Promise.all([
    supabase.rpc("admin_ai_usage_report"),
    supabase.from("ai_settings").select("daily_checks, daily_reviews, daily_transforms, daily_dictation_minutes, monthly_cap_eur, updated_at").maybeSingle(),
    supabase.from("ai_model_prices").select("model, input_eur, output_eur, audio_minute_eur").order("model"),
  ]);
  const report = reportData as Report | null;
  const settings = settingsData as Settings | null;
  const prices = ((pricesData ?? []) as Price[]).sort((a, b) => Number(a.model === "*") - Number(b.model === "*"));

  if (error || !report || !settings) {
    return (
      <AppShell {...shell}>
        <Alert tone="error">Impossibile caricare i consumi dell&apos;IA. Riprova tra un minuto.</Alert>
      </AppShell>
    );
  }

  const cap = Number(settings.monthly_cap_eur);
  const spent = Number(report.month_cost);
  const pct = cap > 0 ? Math.min(100, Math.round((spent / cap) * 100)) : 100;
  const paused = cap <= 0 || spent >= cap;

  return (
    <AppShell
      {...shell}
      description="Quanto costa l'IA questo mese, chi la usa e i limiti che evitano sorprese. I costi sono stime: la fattura vera è sul sito di Mistral."
    >
      <NoticeBox message={pick("message")} />
      <ErrorBox message={pick("error")} />

      <Card className="mb-6">
        <CardHeader icon={<Gauge />} title="Questo mese" description="Il mese e il giorno si contano all'ora italiana." />
        <div className="flex flex-col gap-4 px-5 py-4">
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-2xl font-semibold">
                {euro(spent)} <span className="text-base font-normal text-muted-foreground">su {euro(cap)} di tetto</span>
              </p>
              <p className="text-sm text-muted-foreground">Oggi: {euro(Number(report.day_cost))}</p>
            </div>
            <div
              className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              aria-label="Spesa del mese rispetto al tetto"
            >
              <div
                className={cn("h-full rounded-full", pct >= 90 ? "bg-destructive" : pct >= 70 ? "bg-amber-500" : "bg-primary")}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
          {paused && (
            <Alert tone="error" title="IA in pausa">
              Il tetto del mese è raggiunto (o è a zero): primo filtro, revisione assistita, trasforma in articolo e dettatura sono fermi fino al primo
              del mese prossimo. Per riaccenderli alza il tetto qui sotto.
            </Alert>
          )}
          <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            {(Object.keys(FEATURES) as Latest["feature"][]).map((f) => (
              <div key={f} className="rounded-md border px-3 py-2">
                <dt className="text-muted-foreground">{FEATURES[f]}</dt>
                <dd className="font-medium">
                  {int(report.by_feature[f]?.calls ?? 0)} usi · {euro(report.by_feature[f]?.cost_eur ?? 0)}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-muted-foreground">
            {int(report.month_blocked)} richieste bloccate dai limiti · {int(report.month_errors)} errori del servizio IA.
            Modelli in uso: primo filtro <code>{mistralModel()}</code>, revisione assistita <code>{mistralReviewModel()}</code>,
            trasforma in articolo <code>{mistralTransformModel()}</code>, dettatura <code>{mistralSttModel()}</code>.
          </p>
        </div>
      </Card>

      <Card className="mb-6">
        <CardHeader
          icon={<ListChecks />}
          title="Limiti"
          description="Quando un limite è raggiunto l'IA non parte e la persona legge il motivo. Il primo filtro saltato non blocca l'invio: il revisore vede che l'articolo non è stato controllato."
        />
        <form action={saveLimits} className="grid gap-4 px-5 py-4 sm:grid-cols-2">
          <Field label="Controlli del primo filtro al giorno, per persona">
            <Input name="daily_checks" type="number" min={0} step={1} required defaultValue={settings.daily_checks} />
          </Field>
          <Field label="Revisioni assistite al giorno, per persona" hint="Usano il modello più potente: costano di più.">
            <Input name="daily_reviews" type="number" min={0} step={1} required defaultValue={settings.daily_reviews} />
          </Field>
          <Field label="Trasformazioni in articolo al giorno, per persona" hint="Usano il modello più potente: costano di più.">
            <Input name="daily_transforms" type="number" min={0} step={1} required defaultValue={settings.daily_transforms} />
          </Field>
          <Field label="Minuti di dettatura al giorno, per persona">
            <Input name="daily_dictation_minutes" type="number" min={0} step={1} required defaultValue={settings.daily_dictation_minutes} />
          </Field>
          <Field label="Tetto di spesa al mese per tutta la redazione (euro)" hint="0 mette in pausa tutte le funzioni IA.">
            <Input name="monthly_cap_eur" inputMode="decimal" required defaultValue={decInput(settings.monthly_cap_eur)} />
          </Field>
          <div className="sm:col-span-2">
            <button className={buttonClass("primary", "sm")}>
              <Save aria-hidden />
              Salva limiti
            </button>
          </div>
        </form>
      </Card>

      <Card className="mb-6 overflow-hidden">
        <CardHeader icon={<Users />} title="Chi usa l'IA questo mese" description="Tra parentesi: quanto ha usato oggi." />
        {report.per_user.length === 0 ? (
          <p className="px-5 py-4 text-sm text-muted-foreground">Nessun uso dell&apos;IA questo mese.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Persona</th>
                  <th className="px-3 py-2.5 font-medium">Primo filtro</th>
                  <th className="px-3 py-2.5 font-medium">Revisioni</th>
                  <th className="px-3 py-2.5 font-medium">Dettatura (min)</th>
                  <th className="px-3 py-2.5 font-medium">Token</th>
                  <th className="px-3 py-2.5 font-medium">Bloccate</th>
                  <th className="px-5 py-2.5 text-right font-medium">Spesa</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {report.per_user.map((u) => (
                  <tr key={u.user_id ?? u.name}>
                    <td className="px-5 py-2.5 font-medium">{u.name}</td>
                    <td className="px-3 py-2.5">{int(u.checks)} ({int(u.checks_today)})</td>
                    <td className="px-3 py-2.5">{int(u.reviews)} ({int(u.reviews_today)})</td>
                    <td className="px-3 py-2.5">{dec(u.dictation_minutes)} ({dec(u.dictation_minutes_today)})</td>
                    <td className="px-3 py-2.5">{int(u.tokens)}</td>
                    <td className="px-3 py-2.5">{int(u.blocked)}</td>
                    <td className="px-5 py-2.5 text-right">{euro(u.cost_eur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="mb-6 overflow-hidden">
        <CardHeader icon={<ListChecks />} title="Ultimi 50 usi" />
        {report.latest.length === 0 ? (
          <p className="px-5 py-4 text-sm text-muted-foreground">Ancora nessun uso registrato.</p>
        ) : (
          <ul className="divide-y">
            {report.latest.map((l) => (
              <li key={l.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-5 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {FEATURES[l.feature]} · {l.name}
                    <Pill className={STATUS[l.status].className}>{STATUS[l.status].label}</Pill>
                  </p>
                  <p className="text-muted-foreground">
                    {when(l.created_at)}
                    {l.post_id ? ` · articolo ${l.post_id}` : ""}
                    {l.model ? ` · ${l.model}` : ""}
                    {l.feature === "dettatura"
                      ? ` · ${dec(l.audio_seconds)} secondi di audio`
                      : l.status !== "blocked"
                        ? ` · ${int(l.input_tokens)} + ${int(l.output_tokens)} token`
                        : ""}
                  </p>
                  {l.note && <p className="mt-1 text-muted-foreground">{l.note}</p>}
                </div>
                <p className="font-medium">{euro(l.cost_eur, 4)}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="overflow-hidden">
        <CardHeader
          icon={<Tags />}
          title="Prezzi dei modelli"
          description="Servono solo a stimare la spesa. Euro per milione di token (in entrata e in uscita) e al minuto di audio. Il nome del modello deve essere uguale a quello usato (vedi sopra); “Altri modelli” vale per tutti quelli non in elenco."
        />
        <ul className="divide-y">
          {[...prices, { model: "", input_eur: 0, output_eur: 0, audio_minute_eur: 0 }].map((p) => (
            <li key={p.model || "nuovo"} className="px-5 py-3">
              <form action={savePrice} className="grid items-end gap-3 sm:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))_auto]">
                <Field label={p.model ? "Modello" : "Aggiungi un modello"}>
                  {p.model ? (
                    <>
                      <input type="hidden" name="model" value={p.model} />
                      <span className="flex h-10 items-center text-sm font-medium">{p.model === "*" ? "Altri modelli" : p.model}</span>
                    </>
                  ) : (
                    <Input name="model" placeholder="es. mistral-small-latest" required />
                  )}
                </Field>
                <Field label="Entrata">
                  <Input name="input_eur" inputMode="decimal" required defaultValue={decInput(p.input_eur)} />
                </Field>
                <Field label="Uscita">
                  <Input name="output_eur" inputMode="decimal" required defaultValue={decInput(p.output_eur)} />
                </Field>
                <Field label="Audio al minuto">
                  <Input name="audio_minute_eur" inputMode="decimal" required defaultValue={decInput(p.audio_minute_eur)} />
                </Field>
                <div className="flex gap-2">
                  <button className={buttonClass("secondary", "sm", "h-10")}>
                    <Save aria-hidden />
                    {p.model ? "Salva" : "Aggiungi"}
                  </button>
                  {p.model && p.model !== "*" && (
                    <button formAction={deletePrice} formNoValidate className={buttonClass("ghost", "sm", "h-10")} aria-label={`Elimina il prezzo di ${p.model}`}>
                      <Trash2 aria-hidden />
                    </button>
                  )}
                </div>
              </form>
            </li>
          ))}
        </ul>
      </Card>
    </AppShell>
  );
}
