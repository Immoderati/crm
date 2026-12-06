"use server";

import { redirect } from "next/navigation";
import { getCurrentUser, isAdmin } from "@/lib/auth";
import { cleanDomain, type SourceLevel } from "@/lib/sources/domains";
import { createClient } from "@/lib/supabase/server";

function go(params: Record<string, string>): never {
  redirect(`/fonti?${new URLSearchParams(params).toString()}`);
}

async function requireAdmin() {
  const me = await getCurrentUser();
  if (!isAdmin(me)) go({ error: "Solo un amministratore può cambiare l'elenco delle fonti." });
}

function readLevel(formData: FormData): SourceLevel | null {
  const v = formData.get("level");
  return v === "blocca" || v === "segnala" ? v : null;
}

function readReason(formData: FormData) {
  const reason = String(formData.get("reason") ?? "").replace(/\s+/g, " ").trim();
  if (reason.length < 3) go({ error: "Scrivi il motivo: autori e revisori lo leggono accanto alla fonte." });
  if (reason.length > 500) go({ error: "Il motivo è troppo lungo: massimo 500 caratteri." });
  return reason;
}

export async function addSource(formData: FormData) {
  await requireAdmin();
  const res = cleanDomain(String(formData.get("domain") ?? ""));
  if ("error" in res) go({ error: res.error });
  const level = readLevel(formData);
  if (!level) go({ error: "Scegli se la fonte è bloccata o da segnalare." });
  const reason = readReason(formData);
  const supabase = await createClient();
  const { error } = await supabase.from("source_domains").insert({ domain: res.domain, level, reason });
  if (error) {
    go({
      error:
        error.code === "23505"
          ? `${res.domain} è già nell'elenco: cambialo nella tabella qui sotto.`
          : "Impossibile aggiungere la fonte.",
    });
  }
  go({ message: `${res.domain} aggiunto all'elenco: vale da subito.` });
}

export async function updateSource(formData: FormData) {
  await requireAdmin();
  const domain = String(formData.get("domain") ?? "");
  const level = readLevel(formData);
  if (!level) go({ error: "Scegli se la fonte è bloccata o da segnalare." });
  const reason = readReason(formData);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("source_domains")
    .update({ level, reason })
    .eq("domain", domain)
    .select("domain");
  if (error || !data?.length) go({ error: "Impossibile salvare la fonte." });
  go({ message: `${domain} aggiornato.` });
}

export async function removeSource(formData: FormData) {
  await requireAdmin();
  const domain = String(formData.get("domain") ?? "");
  const supabase = await createClient();
  const { data, error } = await supabase.from("source_domains").delete().eq("domain", domain).select("domain");
  if (error || !data?.length) go({ error: "Impossibile togliere la fonte dall'elenco." });
  go({ message: `${domain} tolto dall'elenco.` });
}
