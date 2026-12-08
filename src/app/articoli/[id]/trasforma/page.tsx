import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ArrowLeft, Check, FileText, RefreshCw, X } from "lucide-react";
import {
  AppShell,
  ErrorBox,
  NotAllowed,
  PendingNotice,
  ShellFallback,
} from "@/components/app-shell";
import { FormPending } from "@/components/form-pending";
import { Card, Field, Textarea, buttonClass } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { PLACEHOLDER_RE, type NewFact, type Placeholder } from "@/lib/ai/transform-text";
import { createClient } from "@/lib/supabase/server";
import { applyTransform, createTransform, discardTransform } from "../../actions";

// "Trasforma in articolo" (modalità appunti): prima la conferma, poi
// l'anteprima con appunti e bozza a confronto. Il testo dell'articolo cambia
// solo con "Usa questa bozza".

// La trasformazione con un modello grande può durare qualche minuto
// (TRANSFORM_TIMEOUT_MS = 240 secondi). 300 è il massimo di Vercel Hobby
// con Fluid compute.
export const maxDuration = 300;

type Proposal = {
  id: number;
  length: string;
  author_note: string;
  notes_title: string;
  notes_excerpt: string;
  notes_content: string;
  draft_title: string;
  draft_excerpt: string;
  draft_content: string;
  placeholders: Placeholder[];
  done: string[];
  unused: string[];
  new_facts: NewFact[];
};

const LENGTHS = [
  { value: "breve", label: "Breve" },
  { value: "normale", label: "Quanto il materiale" },
  { value: "completo", label: "Più completo" },
] as const;

const INDIGO_BUTTON =
  "bg-indigo-700 text-white shadow-sm hover:bg-indigo-800 dark:bg-indigo-500 dark:text-white dark:hover:bg-indigo-400";

export default function TrasformaPage(props: PageProps<"/articoli/[id]/trasforma">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Trasforma {...props} />
    </Suspense>
  );
}

async function Trasforma({ params, searchParams }: PageProps<"/articoli/[id]/trasforma">) {
  const user = await getCurrentUser();
  const { id: rawId } = await params;
  const sp = await searchParams;
  const pick = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const id = Number(rawId);
  const shell = { user, active: "articoli" as const, title: "Trasforma in articolo" };

  if (user.role === "pending") return <AppShell {...shell}><PendingNotice /></AppShell>;

  const supabase = await createClient();
  const { data: post } = Number.isSafeInteger(id)
    ? await supabase
        .from("posts")
        .select("id, title, excerpt, content, status, author:authors(profile_id)")
        .eq("id", id)
        .maybeSingle()
    : { data: null };
  const author = post && (Array.isArray(post.author) ? post.author[0] : post.author);
  if (!post || author?.profile_id !== user.id || post.status !== "draft") {
    return (
      <AppShell {...shell}>
        <NotAllowed text="Puoi trasformare in articolo solo i tuoi appunti in bozza." />
      </AppShell>
    );
  }

  const back = (
    <Link href={`/articoli/${post.id}`} className={buttonClass("ghost")}>
      <ArrowLeft aria-hidden />
      Torna all&apos;articolo
    </Link>
  );

  const t = Number(pick("t"));
  let proposal: Proposal | null = null;
  if (Number.isSafeInteger(t) && t > 0) {
    const { data } = await supabase
      .from("post_transforms")
      .select(
        "id, length, author_note, notes_title, notes_excerpt, notes_content, draft_title, draft_excerpt, draft_content, placeholders, done, unused, new_facts",
      )
      .eq("id", t)
      .eq("post_id", post.id)
      .eq("status", "proposed")
      .maybeSingle();
    proposal = data as Proposal | null;
  }

  if (!proposal) {
    const { data: left } = await supabase.rpc("my_transforms_left");
    return (
      <AppShell {...shell} description="Modalità appunti: dai tuoi ragionamenti a una prima bozza." actions={back}>
        <ErrorBox message={pick("error")} />
        <Confirm postId={post.id} left={typeof left === "number" ? left : null} hasTitle={Boolean(post.title.trim())} />
      </AppShell>
    );
  }

  return (
    <AppShell {...shell} description="Ecco la bozza. Il tuo testo non è ancora cambiato." actions={back}>
      <ErrorBox message={pick("error")} />
      <Preview postId={post.id} p={proposal} />
    </AppShell>
  );
}

function Confirm({ postId, left, hasTitle }: { postId: number; left: number | null; hasTitle: boolean }) {
  return (
    <Card className="mx-auto w-full max-w-2xl">
      <form action={createTransform} className="flex flex-col gap-5 p-5 sm:p-7">
        <input type="hidden" name="id" value={postId} />
        <div className="flex flex-col gap-2">
          <span className="self-start rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
            Modalità appunti
          </span>
          <h2 className="text-xl font-semibold">Trasformo i tuoi ragionamenti in un articolo?</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            L&apos;IA rimette in ordine quello che hai detto o scritto: titolo, sommario e paragrafi. Prima vedi
            un&apos;anteprima accanto ai tuoi appunti. Il testo cambia solo se scegli &quot;Usa questa bozza&quot;.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-relaxed text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-100">
            <p className="mb-1 font-semibold">Cosa fa</p>
            Ordina i ragionamenti, toglie ripetizioni e intercalari (&quot;allora&quot;, &quot;boh&quot;), tiene il tuo
            tono e le tue parole dove può.
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
            <p className="mb-1 font-semibold">Cosa non fa mai</p>
            Non aggiunge fatti, numeri, nomi o fonti. Quello che hai detto con dubbio (&quot;mi pare&quot;) resta un
            dubbio, segnato da verificare.
          </div>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold">Lunghezza</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {LENGTHS.map((l) => (
              <label
                key={l.value}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm has-checked:border-indigo-600 has-checked:bg-indigo-50 dark:has-checked:bg-indigo-950/50"
              >
                <input type="radio" name="length" value={l.value} defaultChecked={l.value === "normale"} className="accent-indigo-700" />
                {l.label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="headings" defaultChecked className="size-4 accent-indigo-700" />
          Proponi anche titolo e sommario{hasTitle ? " (quelli che hai già scritto restano tuoi)" : ""}
        </label>
        <Field label="Indicazione per l'IA (facoltativa)" hint="Es. &quot;parti dai commercianti&quot;. Serve per ordine e taglio, non per aggiungere fatti.">
          <Textarea name="note" rows={2} maxLength={1000} />
        </Field>
        <p className="border-t pt-3 text-xs text-muted-foreground">
          {left !== null && `Ti restano ${left} ${left === 1 ? "trasformazione" : "trasformazioni"} oggi. `}
          I tuoi appunti restano salvati e puoi tornare indietro.
        </p>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
          <FormPending text="L'IA sta scrivendo la bozza: può volerci qualche minuto. Non chiudere la pagina." />
          <Link href={`/articoli/${postId}`} className={buttonClass("secondary")}>
            Annulla
          </Link>
          <button className={buttonClass("primary", "md", INDIGO_BUTTON)} disabled={left === 0}>
            <FileText aria-hidden />
            Prepara l&apos;anteprima
          </button>
        </div>
      </form>
    </Card>
  );
}

// Il testo della bozza, con i segni da completare evidenziati.
function Marked({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(new RegExp(PLACEHOLDER_RE.source, "gi"))) {
    const at = m.index ?? 0;
    out.push(text.slice(last, at));
    out.push(
      <mark key={at} className="rounded-sm border-b-2 border-amber-500 bg-amber-100 px-0.5 text-amber-950 dark:bg-amber-900/60 dark:text-amber-50">
        {m[0]}
      </mark>,
    );
    last = at + m[0].length;
  }
  out.push(text.slice(last));
  return <>{out}</>;
}

function Preview({ postId, p }: { postId: number; p: Proposal }) {
  const hidden = (
    <>
      <input type="hidden" name="id" value={postId} />
      <input type="hidden" name="transform_id" value={p.id} />
    </>
  );
  const toDo = p.placeholders.length + p.new_facts.length;
  return (
    <div className="flex flex-col gap-5">
      <Card className="border-indigo-200 dark:border-indigo-900/60">
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-wide text-indigo-800 uppercase dark:text-indigo-300">
              Modalità appunti · anteprima
            </p>
            <p className="text-sm text-muted-foreground">
              Se scegli &quot;Usa questa bozza&quot; prende il posto del testo. Gli appunti restano salvati e puoi rimetterli.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <form action={discardTransform} className="contents">
              {hidden}
              <button className={buttonClass("secondary")}>
                <X aria-hidden />
                Scarta
              </button>
            </form>
            <form action={applyTransform} className="contents">
              {hidden}
              <button className={buttonClass("primary", "md", INDIGO_BUTTON)}>
                <Check aria-hidden />
                Usa questa bozza
              </button>
            </form>
          </div>
        </div>
      </Card>

      <div className="grid items-start gap-5 lg:grid-cols-[260px_minmax(0,1fr)_280px]">
        <details className="order-3 rounded-lg border bg-muted/50 p-4 lg:order-1" open>
          <summary className="cursor-pointer text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            I tuoi appunti (restano salvati)
          </summary>
          <div className="mt-3 flex flex-col gap-2 text-sm">
            {p.notes_title && <p className="font-semibold">{p.notes_title}</p>}
            {p.notes_excerpt && <p className="italic text-muted-foreground">{p.notes_excerpt}</p>}
            <p className="whitespace-pre-wrap font-serif text-[15px] leading-7 text-muted-foreground">{p.notes_content}</p>
          </div>
        </details>

        <Card className="order-1 p-5 sm:p-8 lg:order-2">
          <article className="flex flex-col gap-4">
            <p className="text-xs font-semibold tracking-wide text-indigo-800 uppercase dark:text-indigo-300">Bozza proposta</p>
            {p.draft_title && <h2 className="font-serif text-2xl leading-tight font-bold sm:text-3xl"><Marked text={p.draft_title} /></h2>}
            {p.draft_excerpt && (
              <p className="border-l-2 border-indigo-400 pl-4 font-serif text-lg italic leading-relaxed text-muted-foreground">
                <Marked text={p.draft_excerpt} />
              </p>
            )}
            <div className="flex flex-col gap-4 font-serif text-[17px] leading-8">
              {p.draft_content.split(/\n{2,}/).map((para, i) => (
                <p key={i}><Marked text={para} /></p>
              ))}
            </div>
          </article>
        </Card>

        <aside className="order-2 flex flex-col gap-4 lg:order-3">
          {toDo > 0 && (
            <Section title={`Da completare (${toDo})`} tone="warning">
              <ol className="flex list-decimal flex-col gap-1.5 pl-4">
                {p.placeholders.map((x, i) => (
                  <li key={`p${i}`}>{x.testo}</li>
                ))}
                {p.new_facts.map((f, i) => (
                  <li key={`f${i}`}>
                    {f.tipo === "numero" ? "Numero" : "Nome"} &quot;{f.testo}&quot;: non l&apos;ho trovato nei tuoi appunti. Controlla che sia giusto.
                  </li>
                ))}
              </ol>
              {p.placeholders.length > 0 && (
                <p className="mt-2 text-xs">
                  I segni tra parentesi quadre restano nel testo: &quot;Manda in revisione&quot; non parte finché non li sistemi.
                </p>
              )}
            </Section>
          )}
          {p.done.length > 0 && (
            <Section title="Cosa ho fatto">
              <ul className="flex list-disc flex-col gap-1.5 pl-4">
                {p.done.map((d, i) => <li key={i}>{d}</li>)}
              </ul>
            </Section>
          )}
          {p.unused.length > 0 && (
            <Section title="Idee dei tuoi appunti che non ho usato">
              <ul className="flex list-disc flex-col gap-1.5 pl-4">
                {p.unused.map((d, i) => <li key={i}>{d}</li>)}
              </ul>
            </Section>
          )}
          <details className="rounded-lg border bg-card p-4">
            <summary className="cursor-pointer text-sm font-medium">Rifai la bozza</summary>
            <form action={createTransform} className="mt-3 flex flex-col gap-3">
              {hidden}
              <input type="hidden" name="length" value={p.length} />
              <input type="hidden" name="headings" value="on" />
              <Field label="Cosa cambiare (facoltativo)" hint="Es. &quot;parti dai commercianti&quot;, &quot;più breve&quot;.">
                <Textarea name="note" rows={3} maxLength={1000} defaultValue={p.author_note} />
              </Field>
              <FormPending text="Sto rifacendo la bozza…" />
              <button className={buttonClass("secondary")}>
                <RefreshCw aria-hidden />
                Rifai la bozza
              </button>
            </form>
          </details>
        </aside>
      </div>
    </div>
  );
}

function Section({ title, tone, children }: { title: string; tone?: "warning"; children: ReactNode }) {
  return (
    <div
      className={
        tone === "warning"
          ? "rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100"
          : "rounded-lg border bg-card p-4 text-sm leading-relaxed"
      }
    >
      <h3 className="mb-2 font-semibold">{title}</h3>
      {children}
    </div>
  );
}
