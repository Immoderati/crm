-- Flusso editoriale: autore -> revisore -> pubblicazione.
-- Gli stati restano quelli di WordPress (colonna posts.status):
--   'draft'   = Bozza
--   'pending' = In revisione
--   'publish' = Pubblicato
-- Le note dei revisori stanno in una tabella nuova (post_reviews), così le
-- tabelle compatibili con WordPress non cambiano.

-- 1. Ruoli ------------------------------------------------------------------

-- "Abilitato": qualsiasi ruolo tranne 'pending'. Vede i contatti e i profili.
create or replace function private.is_staff()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(private.current_role() in ('staff', 'autore', 'revisore', 'admin'), false);
$$;

-- Può scrivere articoli.
create or replace function private.is_writer()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(private.current_role() in ('autore', 'revisore', 'admin'), false);
$$;

-- Può approvare o rimandare gli articoli in revisione.
create or replace function private.is_reviewer()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(private.current_role() in ('revisore', 'admin'), false);
$$;

grant execute on function private.is_writer(), private.is_reviewer() to authenticated, anon;

-- 2. Collegamento tra account (profiles) e autori WordPress (authors) -------

create unique index authors_profile_unique_idx on public.authors (profile_id)
  where profile_id is not null;

-- ID dell'autore WordPress collegato all'utente corrente (o null).
create or replace function private.current_author_id()
returns bigint language sql stable security definer set search_path = ''
as $$
  select id from public.authors where profile_id = (select auth.uid());
$$;

-- Restituisce l'autore dell'utente corrente, creandolo se manca.
-- Se l'admin ha collegato il profilo a un autore del vecchio sito
-- (profiles.legacy_author_id), usa quello: così ritrova i suoi vecchi articoli.
create or replace function private.ensure_current_author()
returns bigint language plpgsql volatile security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  aid bigint;
  prof record;
begin
  if uid is null then
    raise exception 'Accesso richiesto.';
  end if;

  select id into aid from public.authors where profile_id = uid;
  if aid is not null then
    return aid;
  end if;

  select p.display_name, p.legacy_author_id, u.email into prof
  from public.profiles p join auth.users u on u.id = p.id
  where p.id = uid;

  if prof.legacy_author_id is not null then
    update public.authors set profile_id = uid
    where id = prof.legacy_author_id and profile_id is null
    returning id into aid;
    if aid is not null then
      return aid;
    end if;
  end if;

  insert into public.authors (login, email, display_name, registered_at, profile_id)
  values ('app-' || replace(uid::text, '-', ''), prof.email, prof.display_name, now(), uid)
  returning id into aid;
  return aid;
end;
$$;

grant execute on function private.current_author_id(), private.ensure_current_author() to authenticated;

-- Slug unico tra gli articoli pubblicati (aggiunge -2, -3, ... se serve).
create or replace function private.unique_post_slug(p_slug text, p_post_id bigint)
returns text language plpgsql stable security definer set search_path = ''
as $$
declare
  base text := coalesce(nullif(p_slug, ''), 'articolo-' || p_post_id);
  candidate text := base;
  n integer := 1;
begin
  while exists (
    select 1 from public.posts
    where slug = candidate and post_type = 'post' and status = 'publish' and id <> p_post_id
  ) loop
    n := n + 1;
    candidate := base || '-' || n;
  end loop;
  return candidate;
end;
$$;

-- 3. Regole sugli articoli (trigger) ----------------------------------------
-- Gli admin e le importazioni lato server (nessun utente) non hanno vincoli.

create or replace function private.posts_before_insert()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if auth.uid() is null or private.is_admin() then
    return new;
  end if;
  new.author_id := private.ensure_current_author();
  new.post_type := 'post';
  new.status := 'draft';
  new.password := '';
  new.published_at := null;
  new.modified_at := now();
  return new;
end;
$$;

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

  if old.status = 'draft' and mine then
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

create trigger posts_workflow_insert
  before insert on public.posts
  for each row execute function private.posts_before_insert();

create trigger posts_workflow_update
  before update on public.posts
  for each row execute function private.posts_before_update();

-- 4. Sicurezza sugli articoli (RLS) -----------------------------------------
-- Pubblicati: tutti. Bozze e revisioni: l'autore vede le sue, i revisori tutte.

drop policy "posts: pubblicati per tutti, resto staff" on public.posts;

create policy "posts: lettura" on public.posts
  for select to anon, authenticated
  using (
    (status = 'publish' and post_type in ('post', 'page', 'attachment') and password = '')
    or (select private.is_reviewer())
    or (author_id is not null and author_id = (select private.current_author_id()))
  );

create policy "posts: nuova bozza" on public.posts
  for insert to authenticated
  with check ((select private.is_writer()) and status = 'draft' and post_type = 'post');

create policy "posts: modifica autore o revisore" on public.posts
  for update to authenticated
  using (
    ((select private.is_writer()) and status = 'draft' and author_id = (select private.current_author_id()))
    or ((select private.is_reviewer()) and status = 'pending')
  )
  with check (
    ((select private.is_writer()) and status in ('draft', 'pending') and author_id = (select private.current_author_id()))
    or ((select private.is_reviewer()) and status in ('draft', 'pending', 'publish'))
  );

create policy "posts: elimina bozza propria" on public.posts
  for delete to authenticated
  using ((select private.is_writer()) and status = 'draft' and author_id = (select private.current_author_id()));

-- Metadati e commenti seguono la visibilità dell'articolo.
drop policy "post_meta: lettura staff" on public.post_meta;
create policy "post_meta: lettura se il post è visibile" on public.post_meta
  for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));

drop policy "comments: approvati per tutti, resto staff" on public.comments;
create policy "comments: approvati per tutti, resto revisori" on public.comments
  for select to anon, authenticated
  using ((status = '1' and exists (select 1 from public.posts p where p.id = post_id)) or (select private.is_reviewer()));

-- 5. Storico della revisione ------------------------------------------------

create type public.review_action as enum ('submitted', 'approved', 'changes_requested');

create table public.post_reviews (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null default auth.uid(),
  action public.review_action not null,
  note text not null default '',
  created_at timestamptz not null default now()
);
create index post_reviews_post_idx on public.post_reviews (post_id, created_at desc);
create index post_reviews_actor_idx on public.post_reviews (actor_id);

alter table public.post_reviews enable row level security;

create policy "post_reviews: lettura autore o revisore" on public.post_reviews
  for select to authenticated
  using (
    (select private.is_reviewer())
    or exists (
      select 1 from public.posts p
      where p.id = post_id and p.author_id = (select private.current_author_id())
    )
  );

create policy "post_reviews: inserimento" on public.post_reviews
  for insert to authenticated
  with check (
    actor_id = (select auth.uid())
    and (
      (action = 'submitted' and exists (
        select 1 from public.posts p
        where p.id = post_id and p.author_id = (select private.current_author_id())
      ))
      or (action <> 'submitted' and (select private.is_reviewer()))
    )
  );

create policy "post_reviews: gestione admin" on public.post_reviews
  for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- 6. Azioni del flusso (chiamate dall'app via RPC) --------------------------
-- security invoker: valgono le regole RLS e i trigger qui sopra.

-- Crea una bozza e ne restituisce l'ID. L'autore collegato viene creato prima
-- dell'inserimento, così l'utente può subito rileggere la sua bozza.
create or replace function public.create_draft(p_title text, p_excerpt text, p_content text, p_slug text)
returns bigint language plpgsql security invoker set search_path = ''
as $$
declare
  new_id bigint;
begin
  if not private.is_writer() then
    raise exception 'Il tuo account non può scrivere articoli.';
  end if;
  perform private.ensure_current_author();
  insert into public.posts (post_type, status, title, excerpt, content, slug, author_id)
  values ('post', 'draft', coalesce(p_title, ''), coalesce(p_excerpt, ''), coalesce(p_content, ''),
          coalesce(p_slug, ''), private.current_author_id())
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.submit_post(p_post_id bigint)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  update public.posts set status = 'pending'
  where id = p_post_id and status = 'draft';
  if not found then
    raise exception 'Articolo non trovato o non più in bozza.';
  end if;
  insert into public.post_reviews (post_id, action) values (p_post_id, 'submitted');
end;
$$;

create or replace function public.approve_post(p_post_id bigint, p_note text default '')
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  update public.posts set status = 'publish'
  where id = p_post_id and status = 'pending';
  if not found then
    raise exception 'Articolo non trovato o non più in revisione.';
  end if;
  insert into public.post_reviews (post_id, action, note)
  values (p_post_id, 'approved', coalesce(trim(p_note), ''));
end;
$$;

create or replace function public.request_changes(p_post_id bigint, p_note text)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  if coalesce(trim(p_note), '') = '' then
    raise exception 'Scrivi all''autore cosa deve correggere.';
  end if;
  update public.posts set status = 'draft'
  where id = p_post_id and status = 'pending';
  if not found then
    raise exception 'Articolo non trovato o non più in revisione.';
  end if;
  insert into public.post_reviews (post_id, action, note)
  values (p_post_id, 'changes_requested', trim(p_note));
end;
$$;

revoke execute on function public.create_draft(text, text, text, text), public.submit_post(bigint), public.approve_post(bigint, text),
  public.request_changes(bigint, text) from public, anon;
grant execute on function public.create_draft(text, text, text, text), public.submit_post(bigint), public.approve_post(bigint, text),
  public.request_changes(bigint, text) to authenticated;

-- 7. Gestione utenti per l'amministratore -----------------------------------

create or replace function public.admin_list_users()
returns table (id uuid, email text, display_name text, role public.app_role, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Solo un amministratore può vedere gli utenti.';
  end if;
  return query
    select p.id, u.email::text, p.display_name, p.role, p.created_at
    from public.profiles p join auth.users u on u.id = p.id
    order by p.created_at;
end;
$$;

revoke execute on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;
