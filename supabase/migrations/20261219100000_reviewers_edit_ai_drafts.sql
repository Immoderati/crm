-- Bozze della Redazione IA: i revisori le possono modificare.
--
-- L'articolo del giorno non ha un autore con account. Quando un revisore
-- chiede correzioni, l'articolo torna bozza e nessuno poteva più aprirlo per
-- modificarlo (la regola valeva solo per l'autore della bozza). Ora un
-- revisore o un amministratore può modificare e rimandare in revisione le
-- bozze che hanno un articolo del giorno registrato e un autore senza
-- account. Le bozze degli autori umani restano visibili e modificabili solo
-- da loro.

create or replace function private.is_ai_draft(p_post_id bigint)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.posts p
    join public.authors a on a.id = p.author_id
    where p.id = p_post_id
      and p.status = 'draft'
      and a.profile_id is null
      and exists (select 1 from public.daily_articles d where d.post_id = p.id)
  );
$$;

revoke all on function private.is_ai_draft(bigint) from public, anon;
grant execute on function private.is_ai_draft(bigint) to authenticated, service_role;

drop policy "posts: modifica autore o revisore" on public.posts;

create policy "posts: modifica autore o revisore" on public.posts
  for update to authenticated
  using (
    ((select private.is_writer()) and status = 'draft' and author_id = (select private.current_author_id()))
    or ((select private.is_reviewer()) and status = 'pending')
    or ((select private.is_reviewer()) and status = 'draft' and (select private.is_ai_draft(id)))
  )
  with check (
    ((select private.is_writer()) and status in ('draft', 'pending') and author_id = (select private.current_author_id()))
    or ((select private.is_reviewer()) and status in ('draft', 'pending', 'publish'))
  );

-- Stessa funzione di 20261206150100, più il ramo per le bozze dell'IA:
-- un revisore le modifica e le rimanda in revisione (con il solito
-- pulsante, che passa dal controllo automatico).
create or replace function private.posts_before_update()
returns trigger language plpgsql set search_path = ''
as $$
declare
  mine boolean;
begin
  if auth.uid() is null or private.is_admin() then
    if new.status = 'publish' and old.status is distinct from 'publish' then
      new.published_at := coalesce(new.published_at, now());
      new.slug := private.unique_post_slug(new.slug, new.id);
    end if;
    return new;
  end if;

  if new.id <> old.id
     or new.author_id is distinct from old.author_id
     or new.post_type <> old.post_type
     or new.password <> old.password then
    raise exception 'Non puoi cambiare autore o tipo di questo articolo.';
  end if;

  mine := old.author_id is not null and old.author_id = private.current_author_id();

  if old.status = 'draft' and (mine or (private.is_reviewer() and private.is_ai_draft(old.id))) then
    if new.status not in ('draft', 'pending') then
      raise exception 'Solo un revisore può pubblicare un articolo.';
    end if;
    if new.status = 'pending' and length(trim(new.title)) = 0 then
      raise exception 'Scrivi un titolo prima di mandare l''articolo in revisione.';
    end if;
  elsif old.status = 'pending' and private.is_reviewer() then
    if mine then
      raise exception 'Non puoi revisionare un tuo articolo: serve un altro revisore.';
    end if;
    if new.status not in ('pending', 'draft', 'publish') then
      raise exception 'Stato non valido.';
    end if;
    if new.status = 'publish' then
      new.published_at := coalesce(new.published_at, now());
      new.slug := private.unique_post_slug(new.slug, new.id);
    end if;
  else
    raise exception 'Non puoi modificare questo articolo adesso.';
  end if;

  new.modified_at := now();
  return new;
end;
$$;

-- Il "mandato in revisione" di una bozza dell'IA lo registra il revisore.
create or replace function private.is_ai_post(p_post_id bigint)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.posts p
    join public.authors a on a.id = p.author_id
    where p.id = p_post_id
      and a.profile_id is null
      and exists (select 1 from public.daily_articles d where d.post_id = p.id)
  );
$$;

revoke all on function private.is_ai_post(bigint) from public, anon;
grant execute on function private.is_ai_post(bigint) to authenticated, service_role;

drop policy "post_reviews: inserimento" on public.post_reviews;
create policy "post_reviews: inserimento" on public.post_reviews
  for insert to authenticated
  with check (
    actor_id = (select auth.uid())
    and (
      (action = 'submitted' and (
        exists (
          select 1 from public.posts p
          where p.id = post_id and p.author_id = (select private.current_author_id())
        )
        or ((select private.is_reviewer()) and (select private.is_ai_post(post_id)))
      ))
      or (action <> 'submitted' and (select private.is_reviewer()))
    )
  );
