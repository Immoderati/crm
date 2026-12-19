import { createClient } from "@/lib/supabase/server";

// Suggerimenti di tag mentre si scrive nell'editor. Solo per chi può
// scrivere o rivedere articoli; cerca tra i tag esistenti, i più usati prima.
export async function GET(request: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return Response.json({ tags: [] }, { status: 401 });
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).single();
  if (!["autore", "revisore", "admin"].includes(profile?.role ?? "")) return Response.json({ tags: [] }, { status: 403 });

  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 2) return Response.json({ tags: [] });
  const like = q.replace(/[\\%_]/g, (c) => `\\${c}`);
  const { data: rows } = await supabase
    .from("terms")
    .select("name, slug")
    .eq("taxonomy", "post_tag")
    .ilike("name", `%${like}%`)
    .order("count", { ascending: false })
    .limit(8);
  return Response.json({ tags: rows ?? [] });
}
