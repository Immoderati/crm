-- Primo filtro IA: prima di andare in revisione, un articolo viene controllato
-- (ortografia, sintassi, fonti mancanti). Ogni controllo resta salvato qui,
-- così l'autore vede i suggerimenti e il revisore vede il report.
-- Le tabelle compatibili con WordPress non cambiano.

-- 1. Impronta del testo ------------------------------------------------------
-- Serve a sapere se un controllo riguarda il testo attuale dell'articolo.

create or replace function private.post_content_hash(p_post_id bigint)
returns text language sql stable security definer set search_path = ''
as $$
  select md5(coalesce(title, '') || chr(10) || coalesce(excerpt, '') || chr(10) || coalesce(content, ''))
  from public.posts where id = p_post_id;
$$;

grant execute on function private.post_content_hash(bigint) to authenticated;

-- 2. Tabella dei controlli ---------------------------------------------------
--   pass        = superato
--   fail        = ci sono problemi bloccanti
--   unavailable = controllo IA non attivo (manca la chiave)
--   error       = il servizio IA non ha risposto

create type public.ai_check_verdict as enum ('pass', 'fail', 'unavailable', 'error');

create table public.post_ai_checks (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  content_hash text not null default '',
  verdict public.ai_check_verdict not null,
  model text not null default '',
  summary text not null default '',
  blocking_reasons jsonb not null default '[]'::jsonb,
  suggestions jsonb not null default '[]'::jsonb,
  source_gaps jsonb not null default '[]'::jsonb,
  -- Scelte dell'autore sui suggerimenti: { "s1": "accepted" | "rejected" | "applied" | "not_found" }
  decisions jsonb not null default '{}'::jsonb,
  error text not null default ''
);
create index post_ai_checks_post_idx on public.post_ai_checks (post_id, id desc);
create index post_ai_checks_created_by_idx on public.post_ai_checks (created_by);

-- L'impronta la calcola sempre il database, dal testo salvato.
create or replace function private.post_ai_checks_before_insert()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.content_hash := coalesce(private.post_content_hash(new.post_id), '');
  new.created_at := now();
  if auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  return new;
end;
$$;

create trigger post_ai_checks_insert
  before insert on public.post_ai_checks
  for each row execute function private.post_ai_checks_before_insert();

alter table public.post_ai_checks enable row level security;

create policy "post_ai_checks: lettura autore o revisore" on public.post_ai_checks
  for select to authenticated
  using (
    (select private.is_reviewer())
    or exists (
      select 1 from public.posts p
      where p.id = post_id and p.author_id = (select private.current_author_id())
    )
  );

-- Solo l'autore, sulle sue bozze.
create policy "post_ai_checks: inserimento autore" on public.post_ai_checks
  for insert to authenticated
  with check (
    exists (
      select 1 from public.posts p
      where p.id = post_id and p.status = 'draft'
        and p.author_id = (select private.current_author_id())
    )
  );

create policy "post_ai_checks: scelte autore" on public.post_ai_checks
  for update to authenticated
  using (
    exists (
      select 1 from public.posts p
      where p.id = post_id and p.status = 'draft'
        and p.author_id = (select private.current_author_id())
    )
  )
  with check (
    exists (
      select 1 from public.posts p
      where p.id = post_id and p.status = 'draft'
        and p.author_id = (select private.current_author_id())
    )
  );

create policy "post_ai_checks: gestione admin" on public.post_ai_checks
  for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- L'autore può cambiare solo le sue scelte (e il verdetto che ne deriva).
revoke update on public.post_ai_checks from authenticated, anon;
grant update (decisions, verdict, blocking_reasons) on public.post_ai_checks to authenticated;

-- 3. Mandare in revisione: serve un controllo sul testo attuale -------------
-- Il controllo più recente sul testo attuale non deve essere "fail".
-- Se l'IA non è attiva o non risponde ("unavailable", "error") l'articolo
-- può partire lo stesso: il revisore lo vede nel report.

create or replace function public.submit_post(p_post_id bigint)
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  last_verdict public.ai_check_verdict;
begin
  select c.verdict into last_verdict
  from public.post_ai_checks c
  where c.post_id = p_post_id
    and c.content_hash = private.post_content_hash(p_post_id)
  order by c.id desc
  limit 1;

  if last_verdict is null then
    raise exception 'Prima di mandarlo in revisione l''articolo deve passare il controllo automatico.';
  end if;
  if last_verdict = 'fail' then
    raise exception 'Il controllo automatico ha trovato problemi da sistemare prima della revisione.';
  end if;

  update public.posts set status = 'pending'
  where id = p_post_id and status = 'draft';
  if not found then
    raise exception 'Articolo non trovato o non più in bozza.';
  end if;
  insert into public.post_reviews (post_id, action) values (p_post_id, 'submitted');
end;
$$;

revoke execute on function public.submit_post(bigint) from public, anon;
grant execute on function public.submit_post(bigint) to authenticated;
