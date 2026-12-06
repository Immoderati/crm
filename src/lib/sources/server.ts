import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { PostText } from "@/lib/ai/check";
import { findListed, type ListedHit, type SourceDomain } from "./domains";
import { LIMITI, checkLinks, linksToCheck, type LinkResult } from "./link-check";

export type LinkCheck = {
  id: number;
  post_id: number;
  created_at: string;
  content_hash: string;
  results: LinkResult[];
};

// L'elenco delle fonti bloccate o da segnalare (legge chi scrive).
export async function loadSourceList(supabase: SupabaseClient): Promise<SourceDomain[]> {
  const { data, error } = await supabase.from("source_domains").select("domain, level, reason").order("domain");
  if (error) {
    console.error("[fonti] elenco", error.message);
    return [];
  }
  return (data ?? []) as SourceDomain[];
}

export async function listedSources(supabase: SupabaseClient, post: PostText): Promise<ListedHit[]> {
  return findListed(post, await loadSourceList(supabase));
}

export function blockedText(hits: ListedHit[]) {
  const blocked = hits.filter((h) => h.level === "blocca");
  if (!blocked.length) return null;
  return blocked.map((h) => `${h.domain} (motivo: ${h.reason})`).join("; ");
}

export async function latestLinkCheck(supabase: SupabaseClient, postId: number): Promise<LinkCheck | null> {
  const { data } = await supabase
    .from("post_link_checks")
    .select("id, post_id, created_at, content_hash, results")
    .eq("post_id", postId)
    .order("id", { ascending: false })
    .limit(1);
  return (data?.[0] ?? null) as LinkCheck | null;
}

// Troppo presto per ricontrollare? (un controllo al minuto per articolo)
export function tooSoon(last: LinkCheck | null, hash: string, now = Date.now()) {
  return Boolean(
    last && last.content_hash === hash && now - new Date(last.created_at).getTime() < LIMITI.attesaMinimaMs,
  );
}

// Controlla i link e salva l'esito con la chiave segreta (writer). Va
// chiamata solo dopo aver verificato che l'utente può lavorare sull'articolo.
export async function runLinkCheck(
  writer: SupabaseClient,
  postId: number,
  post: PostText,
  userId: string | null,
): Promise<LinkCheck | null> {
  const { urls } = linksToCheck(post);
  const results = urls.length ? await checkLinks(urls) : [];
  const { data, error } = await writer
    .from("post_link_checks")
    .insert({ post_id: postId, created_by: userId, results })
    .select("id, post_id, created_at, content_hash, results")
    .single();
  if (error) {
    console.error("[fonti] salvataggio controllo link", error.message);
    return null;
  }
  return data as LinkCheck;
}
