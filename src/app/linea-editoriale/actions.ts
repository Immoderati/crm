"use server";

import { redirect } from "next/navigation";
import { getCurrentUser, isAdmin } from "@/lib/auth";
import { STANDARD } from "@/lib/ai/standards";
import { createClient } from "@/lib/supabase/server";

function go(path: string, params: Record<string, string>): never {
  redirect(`${path}?${new URLSearchParams(params).toString()}`);
}

// Salva una NUOVA versione della linea editoriale (le vecchie restano).
export async function saveGuidelines(formData: FormData) {
  const user = await getCurrentUser();
  if (!isAdmin(user)) go("/linea-editoriale", { error: "Solo un amministratore può modificare la linea editoriale." });

  const content = String(formData.get("content") ?? "").replace(/\r\n?/g, "\n").trim();
  const note = String(formData.get("note") ?? "").trim().slice(0, 300);
  if (content.length > STANDARD.lineaEditorialeMaxCaratteri) {
    go("/linea-editoriale/modifica", {
      error: `La linea editoriale è troppo lunga: massimo ${STANDARD.lineaEditorialeMaxCaratteri.toLocaleString("it-IT")} caratteri (ora ${content.length.toLocaleString("it-IT")}). Accorciala.`,
    });
  }

  const supabase = await createClient();
  const { data: last } = await supabase
    .from("editorial_guidelines")
    .select("content")
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if ((last?.content ?? "") === content) {
    go("/linea-editoriale/modifica", { error: "Non hai cambiato niente: il testo è uguale alla versione attiva." });
  }

  const { error } = await supabase.from("editorial_guidelines").insert({ content, note });
  if (error) {
    console.error("[linea-editoriale]", error.message);
    go("/linea-editoriale/modifica", { error: "Impossibile salvare la linea editoriale." });
  }
  go("/linea-editoriale", {
    message: content
      ? "Nuova versione salvata. Da adesso i controlli IA usano questa."
      : "Linea editoriale svuotata. I controlli IA non la usano più finché non ne scrivi una nuova.",
  });
}
