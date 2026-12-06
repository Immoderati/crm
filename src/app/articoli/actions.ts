"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { slugify } from "@/lib/posts";

const text = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");
const postId = (formData: FormData) => {
  const id = Number(formData.get("id"));
  if (!Number.isSafeInteger(id) || id <= 0) redirect("/articoli");
  return id;
};

// I messaggi scritti dal database (codice P0001) sono già in italiano semplice.
function dbMessage(error: { code?: string; message: string }, fallback: string) {
  return error.code === "P0001" ? error.message : fallback;
}

function go(path: string, params: Record<string, string>): never {
  redirect(`${path}?${new URLSearchParams(params).toString()}`);
}

function fields(formData: FormData) {
  const title = text(formData.get("title"));
  return {
    title,
    excerpt: text(formData.get("excerpt")),
    content: text(formData.get("content")),
    slug: slugify(title),
  };
}

export async function createDraft(formData: FormData) {
  const f = fields(formData);
  if (!f.title && !f.content) {
    go("/articoli/nuovo", { error: "Scrivi almeno un titolo o un testo." });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_draft", {
    p_title: f.title,
    p_excerpt: f.excerpt,
    p_content: f.content,
    p_slug: f.slug,
  });
  if (error || data == null) {
    go("/articoli/nuovo", {
      error: error ? dbMessage(error, "Impossibile salvare la bozza.") : "Impossibile salvare la bozza.",
    });
  }

  go(`/articoli/${data}`, { message: "Bozza salvata." });
}

async function saveDraft(id: number, formData: FormData) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("posts")
    .update(fields(formData))
    .eq("id", id)
    .eq("status", "draft")
    .select("id");
  if (error) return dbMessage(error, "Impossibile salvare la bozza.");
  if (!data?.length) return "Non puoi più modificare questo articolo.";
  return null;
}

export async function updateDraft(formData: FormData) {
  const id = postId(formData);
  const err = await saveDraft(id, formData);
  if (err) go(`/articoli/${id}`, { error: err });
  go(`/articoli/${id}`, { message: "Bozza salvata." });
}

export async function submitForReview(formData: FormData) {
  const id = postId(formData);
  const err = await saveDraft(id, formData);
  if (err) go(`/articoli/${id}`, { error: err });

  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_post", { p_post_id: id });
  if (error) go(`/articoli/${id}`, { error: dbMessage(error, "Impossibile mandare in revisione.") });
  go(`/articoli/${id}`, { message: "Articolo mandato in revisione." });
}

export async function deleteDraft(formData: FormData) {
  const id = postId(formData);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("posts")
    .delete()
    .eq("id", id)
    .eq("status", "draft")
    .select("id");
  if (error || !data?.length) {
    go(`/articoli/${id}`, { error: "Impossibile eliminare la bozza." });
  }
  go("/articoli", { message: "Bozza eliminata." });
}

export async function approve(formData: FormData) {
  const id = postId(formData);
  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_post", {
    p_post_id: id,
    p_note: text(formData.get("note")),
  });
  if (error) go(`/articoli/${id}`, { error: dbMessage(error, "Impossibile pubblicare l'articolo.") });
  go("/revisione", { message: "Articolo approvato e pubblicato." });
}

export async function sendBack(formData: FormData) {
  const id = postId(formData);
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_changes", {
    p_post_id: id,
    p_note: text(formData.get("note")),
  });
  if (error) go(`/articoli/${id}`, { error: dbMessage(error, "Impossibile rimandare l'articolo.") });
  go("/revisione", { message: "Articolo rimandato all'autore." });
}
