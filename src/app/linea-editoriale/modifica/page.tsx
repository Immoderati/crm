import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, Save } from "lucide-react";
import { AppShell, ErrorBox, NotAllowed, ShellFallback } from "@/components/app-shell";
import { Alert, Card, Field, Input, Textarea, buttonClass } from "@/components/ui";
import { STANDARD } from "@/lib/ai/standards";
import { getCurrentUser, isAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { saveGuidelines } from "../actions";

const ESEMPIO = `# Linea editoriale di Immoderati

## Chi siamo
Scriviamo per chi vuole capire, non per chi vuole tifare.

## Regole obbligatorie
- Ogni numero deve avere una fonte.
- Mai titoli acchiappaclic o domande retoriche nel titolo.
- Le accuse a persone precise vanno sempre attribuite e verificate.

## Stile (consigli)
- Frasi brevi, una idea per frase.
- Il sommario dice in due righe cosa è successo.`;

export default function ModificaPage(props: PageProps<"/linea-editoriale/modifica">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Modifica {...props} />
    </Suspense>
  );
}

async function Modifica({ searchParams }: PageProps<"/linea-editoriale/modifica">) {
  const user = await getCurrentUser();
  const sp = await searchParams;
  const pick = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const shell = { user, active: "linea" as const, title: "Modifica la linea editoriale" };

  if (!isAdmin(user)) {
    return <AppShell {...shell}><NotAllowed text="Solo un amministratore può modificare la linea editoriale." /></AppShell>;
  }

  // Parte dalla versione attiva, oppure da una vecchia ("Riprendi questa versione").
  const supabase = await createClient();
  const from = Number(pick("da"));
  let query = supabase.from("editorial_guidelines").select("id, content").order("id", { ascending: false }).limit(1);
  if (Number.isSafeInteger(from) && from > 0) query = query.eq("id", from);
  const { data: base } = await query.maybeSingle();
  const max = STANDARD.lineaEditorialeMaxCaratteri;

  return (
    <AppShell
      {...shell}
      description="Ogni salvataggio crea una nuova versione. Le vecchie restano nell'elenco &quot;Versioni&quot;."
      actions={
        <Link href="/linea-editoriale" className={buttonClass("ghost")}>
          <ArrowLeft aria-hidden />
          Linea editoriale
        </Link>
      }
    >
      <ErrorBox message={pick("error")} />
      {pick("da") && base && (
        <Alert tone="info">Stai partendo dalla versione n. {base.id}. Quando salvi diventa la nuova versione in uso.</Alert>
      )}
      <form action={saveGuidelines} className="flex flex-col gap-4">
        <Card className="flex flex-col gap-5 p-5 sm:p-6">
          <Field
            label="Testo della linea editoriale"
            hint={`Massimo ${max.toLocaleString("it-IT")} caratteri. Puoi usare # per i titoli e - per gli elenchi. Scrivi "obbligatorio", "sempre" o "mai" nelle regole che contano di più: l'IA le segnala come "Importanti".`}
          >
            <Textarea
              name="content"
              rows={22}
              maxLength={max}
              defaultValue={base?.content ?? ""}
              placeholder={ESEMPIO}
              className="font-mono text-sm"
            />
          </Field>
          <Field label="Cosa hai cambiato (facoltativo)" hint="Es. &quot;Aggiunta la regola sui titoli&quot;. Si vede nell'elenco delle versioni.">
            <Input name="note" maxLength={300} />
          </Field>
        </Card>
        <Alert tone="info">
          L&apos;IA la usa in due momenti: nel primo filtro dell&apos;autore (solo avvisi, non ferma l&apos;invio) e nella
          revisione assistita del revisore. Non pubblica mai niente: decide sempre il revisore. Se svuoti il testo e
          salvi, i controlli non usano più nessuna linea editoriale.
        </Alert>
        <div className="sticky bottom-0 z-10 -mx-4 flex justify-end gap-3 border-t bg-background/90 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border">
          <button className={buttonClass("primary")}>
            <Save aria-hidden />
            Salva nuova versione
          </button>
        </div>
      </form>
    </AppShell>
  );
}
