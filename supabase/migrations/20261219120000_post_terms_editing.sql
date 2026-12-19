-- Categorie e tag scelti da autori e revisori.
--
-- Prima solo gli admin scrivevano in `terms`/`post_terms` (importer a parte):
-- gli articoli nuovi non avevano nessuna categoria o tag. Ora la funzione
-- `set_post_terms` sostituisce categorie e tag di un articolo, con questi limiti:
--   * categorie: solo quelle che esistono già (1-3, anche nessuna);
--   * tag: esistenti o nuovi (max 8), un tag nuovo nasce come `post_tag`;
--   * chi può farlo: l'autore sulla sua bozza, un revisore sugli articoli in
--     revisione (non i propri) e sulle bozze della Redazione IA, un admin su
--     qualunque articolo; il server (chiave segreta, senza utente) sempre.
-- Gli altri tipi di termini (menu, ecc.) non si toccano. `terms.count` conta
-- gli articoli pubblicati, come in WordPress.

create or replace function public.set_post_terms(
  p_post_id bigint,
  p_category_ids bigint[],
  p_tags jsonb
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_post record;
  v_old bigint[];
  v_new bigint[] := '{}';
  v_cat bigint;
  v_tag jsonb;
  v_name text;
  v_slug text;
  v_id bigint;
  v_n integer := 0;
  v_cats bigint[] := coalesce(p_category_ids, '{}');
begin
  select p.id, p.status, p.author_id into v_post from public.posts p where p.id = p_post_id and p.post_type = 'post';
  if not found then
    raise exception 'Articolo non trovato.';
  end if;

  if auth.uid() is not null and not private.is_admin() then
    if not coalesce(
      (v_post.status = 'draft' and private.is_writer() and v_post.author_id = private.current_author_id())
      or (v_post.status = 'draft' and private.is_reviewer() and private.is_ai_draft(v_post.id))
      or (v_post.status = 'pending' and private.is_reviewer() and v_post.author_id is distinct from private.current_author_id()),
      false
    ) then
      raise exception 'Non puoi cambiare le categorie di questo articolo adesso.';
    end if;
  end if;

  if jsonb_typeof(coalesce(p_tags, '[]'::jsonb)) <> 'array' then
    raise exception 'Elenco dei tag non valido.';
  end if;
  if coalesce(array_length(v_cats, 1), 0) > 3 then
    raise exception 'Scegli al massimo 3 categorie.';
  end if;
  if jsonb_array_length(coalesce(p_tags, '[]'::jsonb)) > 8 then
    raise exception 'Scegli al massimo 8 tag.';
  end if;

  select coalesce(array_agg(pt.term_id), '{}') into v_old
  from public.post_terms pt join public.terms t on t.id = pt.term_id
  where pt.post_id = p_post_id and t.taxonomy in ('category', 'post_tag');

  delete from public.post_terms pt using public.terms t
  where pt.post_id = p_post_id and t.id = pt.term_id and t.taxonomy in ('category', 'post_tag');

  foreach v_cat in array v_cats loop
    if not exists (select 1 from public.terms where id = v_cat and taxonomy = 'category') then
      raise exception 'Categoria non valida.';
    end if;
    insert into public.post_terms (post_id, term_id, term_order) values (p_post_id, v_cat, v_n)
      on conflict do nothing;
    v_new := v_new || v_cat;
    v_n := v_n + 1;
  end loop;

  for v_tag in select * from jsonb_array_elements(coalesce(p_tags, '[]'::jsonb)) loop
    v_name := btrim(coalesce(v_tag ->> 'name', ''));
    v_slug := btrim(coalesce(v_tag ->> 'slug', ''));
    if char_length(v_name) < 2 or char_length(v_name) > 60 or v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_slug) > 80 then
      raise exception 'Tag non valido: "%".', v_name;
    end if;
    select id into v_id from public.terms where taxonomy = 'post_tag' and slug = v_slug;
    if v_id is null then
      insert into public.terms (taxonomy, name, slug) values ('post_tag', v_name, v_slug) returning id into v_id;
    end if;
    insert into public.post_terms (post_id, term_id, term_order) values (p_post_id, v_id, v_n)
      on conflict do nothing;
    v_new := v_new || v_id;
    v_n := v_n + 1;
  end loop;

  update public.terms t
  set count = (
    select count(*) from public.post_terms pt join public.posts p on p.id = pt.post_id
    where pt.term_id = t.id and p.status = 'publish'
  )
  where t.id = any (v_old || v_new);
end;
$$;

revoke all on function public.set_post_terms(bigint, bigint[], jsonb) from public, anon;
grant execute on function public.set_post_terms(bigint, bigint[], jsonb) to authenticated, service_role;

-- Quando un articolo viene pubblicato (o smette di esserlo) si riallinea il
-- conteggio dei suoi termini: menu e sitemap mostrano solo i termini con
-- almeno un articolo pubblicato.
create or replace function private.sync_term_counts_on_status()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (new.status = 'publish') is distinct from (old.status = 'publish') then
    update public.terms t
    set count = (
      select count(*) from public.post_terms pt join public.posts p on p.id = pt.post_id
      where pt.term_id = t.id and p.status = 'publish'
    )
    where t.id in (select term_id from public.post_terms where post_id = new.id);
  end if;
  return null;
end;
$$;

create trigger posts_sync_term_counts
  after update of status on public.posts
  for each row execute function private.sync_term_counts_on_status();
