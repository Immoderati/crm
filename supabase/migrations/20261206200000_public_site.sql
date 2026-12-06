-- Sito pubblico (lettori senza account).
-- I lettori anonimi (ruolo "anon") possono leggere SOLO:
--   * articoli pubblicati (regola "posts: lettura" già esistente: status = 'publish',
--     senza password; bozze e articoli in revisione restano invisibili);
--   * categorie e tag (già pubblici) e i legami articolo-termine dei pubblicati;
--   * dell'autore: solo id, slug (nicename) e nome mostrato, e solo se ha almeno
--     un articolo pubblicato. Niente email, login, url o collegamento al profilo;
--   * l'immagine di copertina degli articoli pubblicati (funzione qui sotto).
-- Restano chiusi agli anonimi: profili, contatti, inviti, note dei revisori
-- (post_reviews), controlli e revisioni IA, linea editoriale, metadati.

-- 1. Autori: colonne minime, solo per chi ha pubblicato ---------------------

revoke select on public.authors from anon;
grant select (id, nicename, display_name) on public.authors to anon;

drop policy if exists "authors: lettura pubblica autori pubblicati" on public.authors;
create policy "authors: lettura pubblica autori pubblicati" on public.authors
  for select to anon
  using (
    exists (
      select 1 from public.posts p
      where p.author_id = authors.id
        and p.post_type = 'post'
        and p.status = 'publish'
        and p.password = ''
    )
  );

-- 2. Commenti: gli anonimi non leggono mai email e IP di chi ha commentato ---

revoke select on public.comments from anon;
grant select (id, post_id, parent_id, author_name, author_url, content, comment_type, created_at)
  on public.comments to anon;

-- 3. Nessuna scrittura per gli anonimi (difesa in più oltre alle regole RLS) -

revoke insert, update, delete, truncate on
  public.posts, public.post_meta, public.terms, public.term_meta, public.post_terms,
  public.authors, public.author_meta, public.comments, public.comment_meta, public.site_options
  from anon;

-- 4. Copertine degli articoli pubblicati ------------------------------------
-- In WordPress la copertina è il meta "_thumbnail_id" che punta a un allegato.
-- Gli allegati hanno stato "inherit" e i metadati non sono pubblici, quindi una
-- funzione restituisce solo i dati dell'immagine, solo per articoli pubblicati.

create or replace function public.public_post_covers(p_post_ids bigint[])
returns table (post_id bigint, url text, storage_path text, alt text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id,
         a.guid,
         a.storage_path,
         coalesce(
           (select am.meta_value from public.post_meta am
            where am.post_id = a.id and am.meta_key = '_wp_attachment_image_alt'
            order by am.id limit 1),
           ''
         )
  from public.posts p
  join lateral (
    select pm.meta_value from public.post_meta pm
    where pm.post_id = p.id and pm.meta_key = '_thumbnail_id'
    order by pm.id desc limit 1
  ) t on true
  join public.posts a
    on a.id = case when t.meta_value ~ '^[0-9]+$' then t.meta_value::bigint end
   and a.post_type = 'attachment'
   and a.mime_type like 'image/%'
  where p.id = any(coalesce(p_post_ids, '{}'))
    and p.post_type = 'post'
    and p.status = 'publish'
    and p.password = ''
  limit 500;
$$;

revoke execute on function public.public_post_covers(bigint[]) from public;
grant execute on function public.public_post_covers(bigint[]) to anon, authenticated;
