-- Fonti più affidabili.
--
-- 1. source_domains: l'elenco delle fonti che l'amministratore vuole tenere
--    d'occhio, con il motivo scritto da lui. Regola semplice, senza IA:
--      'blocca'   = fonte bloccata: un articolo che la cita (con un link) non
--                   può andare in revisione né essere pubblicato;
--      'segnala'  = fonte da segnalare: l'articolo va avanti, ma autore e
--                   revisore vedono l'avviso con il motivo.
--    Un dominio vale anche per i suoi sottodomini (example.com copre
--    news.example.com). Leggono tutti quelli che scrivono (così l'autore sa
--    in anticipo cosa evitare); scrive solo l'admin.
-- 2. submit_post e approve_post rifiutano gli articoli con una fonte bloccata:
--    il controllo è nel database, così vale anche per chiamate dirette.
-- 3. post_link_checks: l'esito del controllo dei link delle fonti (esiste?
--    risponde?). Lo scrive solo il server con la chiave segreta, come i
--    controlli IA; leggono autore e revisori.
-- 4. post_ai_checks.weak_sources: fonti deboli trovate dal primo filtro IA,
--    ognuna con il motivo scritto (solo avvisi, non fermano l'articolo).

-- 1. Elenco delle fonti ------------------------------------------------------

create table public.source_domains (
  domain text primary key
    check (length(domain) <= 253 and domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'),
  level text not null check (level in ('blocca', 'segnala')),
  reason text not null check (length(trim(reason)) between 3 and 500),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);

comment on table public.source_domains is
  'Fonti bloccate (blocca) o da segnalare (segnala) con il motivo scritto dall''admin. Vale anche per i sottodomini.';

create or replace function private.source_domains_before_write()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.reason := trim(new.reason);
  new.updated_at := now();
  new.updated_by := auth.uid();
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := auth.uid();
  end if;
  return new;
end;
$$;

create trigger source_domains_before_write
  before insert or update on public.source_domains
  for each row execute function private.source_domains_before_write();

alter table public.source_domains enable row level security;

create policy "source_domains: lettura chi scrive" on public.source_domains
  for select to authenticated using ((select private.is_writer()));
create policy "source_domains: inserimento admin" on public.source_domains
  for insert to authenticated with check ((select private.is_admin()));
create policy "source_domains: modifica admin" on public.source_domains
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "source_domains: eliminazione admin" on public.source_domains
  for delete to authenticated using ((select private.is_admin()));

revoke all on public.source_domains from anon, authenticated;
grant select, insert, delete on public.source_domains to authenticated;
grant update (level, reason) on public.source_domains to authenticated;
grant select on public.source_domains to service_role;

-- 2. Domini citati in un testo -------------------------------------------------
-- Stessa regola di src/lib/sources/domains.ts (urlHosts): si guardano i link
-- http/https; il dominio si scrive in minuscolo, senza utente, porta, punto
-- finale e "www.".

create or replace function private.normalize_host(p_host text)
returns text language sql immutable set search_path = ''
as $$
  select regexp_replace(
    rtrim(regexp_replace(regexp_replace(lower(p_host), '^.*@', ''), ':[0-9]*$', ''), '.'),
    '^www\.', '');
$$;

create or replace function private.text_hosts(p_text text)
returns setof text language sql immutable set search_path = ''
as $$
  select distinct private.normalize_host(m[1])
  from regexp_matches(coalesce(p_text, ''), 'https?://([^/\s"''<>()\\?#]+)', 'gi') as m
  where private.normalize_host(m[1]) <> '';
$$;

-- Le fonti in elenco citate da un articolo (sommario e testo).
create or replace function private.post_listed_sources(p_post_id bigint)
returns table (domain text, level text, reason text)
language sql stable security definer set search_path = ''
as $$
  select distinct d.domain, d.level, d.reason
  from public.posts p
  cross join lateral private.text_hosts(coalesce(p.excerpt, '') || chr(10) || coalesce(p.content, '')) as h(host)
  join public.source_domains d on h.host = d.domain or h.host like '%.' || d.domain
  where p.id = p_post_id
  order by d.domain;
$$;

revoke execute on function private.post_listed_sources(bigint) from public, anon;
grant execute on function private.post_listed_sources(bigint) to authenticated, service_role;
grant execute on function private.text_hosts(text), private.normalize_host(text) to authenticated, service_role;

-- Primo motivo di blocco, già scritto per l'utente (null = nessuna fonte bloccata).
create or replace function private.blocked_source_message(p_post_id bigint)
returns text language sql stable security definer set search_path = ''
as $$
  select format('%s (motivo: %s)', s.domain, s.reason)
  from private.post_listed_sources(p_post_id) s
  where s.level = 'blocca'
  order by s.domain
  limit 1;
$$;

revoke execute on function private.blocked_source_message(bigint) from public, anon;
grant execute on function private.blocked_source_message(bigint) to authenticated;

-- 3. submit_post e approve_post con la lista delle fonti ----------------------

-- Come 20261206191000_submit_only_via_button.sql, più il controllo delle
-- fonti bloccate (prima del verdetto IA: è la regola più forte).
create or replace function public.submit_post(p_post_id bigint)
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  last_verdict public.ai_check_verdict;
  blocked text;
begin
  blocked := private.blocked_source_message(p_post_id);
  if blocked is not null then
    raise exception 'L''articolo cita una fonte bloccata dalla redazione: %. Togli il link e usa un''altra fonte.', blocked;
  end if;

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

  -- Valido solo fino alla fine di questa transazione.
  perform set_config('immoderati.submit_post', 'on', true);
  update public.posts set status = 'pending'
  where id = p_post_id and status = 'draft';
  if not found then
    raise exception 'Articolo non trovato o non più in bozza.';
  end if;
  perform set_config('immoderati.submit_post', '', true);
  insert into public.post_reviews (post_id, action) values (p_post_id, 'submitted');
end;
$$;

-- Come 20261206150100_editorial_workflow.sql, più il controllo delle fonti
-- bloccate (il dominio può essere stato bloccato dopo l'invio).
create or replace function public.approve_post(p_post_id bigint, p_note text default '')
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  blocked text;
begin
  blocked := private.blocked_source_message(p_post_id);
  if blocked is not null then
    raise exception 'Non si può pubblicare: l''articolo cita una fonte bloccata dalla redazione: %. Rimandalo all''autore.', blocked;
  end if;
  update public.posts set status = 'publish'
  where id = p_post_id and status = 'pending';
  if not found then
    raise exception 'Articolo non trovato o non più in revisione.';
  end if;
  insert into public.post_reviews (post_id, action, note)
  values (p_post_id, 'approved', coalesce(trim(p_note), ''));
end;
$$;

revoke execute on function public.submit_post(bigint), public.approve_post(bigint, text) from public, anon;
grant execute on function public.submit_post(bigint), public.approve_post(bigint, text) to authenticated;

-- 4. Controllo dei link ---------------------------------------------------------
-- results: [{ url, host, status, code, detail, final_url }]
--   status = ok | broken | unreachable | uncertain | refused

create table public.post_link_checks (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  content_hash text not null default '',
  results jsonb not null default '[]'::jsonb check (jsonb_typeof(results) = 'array')
);
create index post_link_checks_post_idx on public.post_link_checks (post_id, id desc);
create index post_link_checks_created_by_idx on public.post_link_checks (created_by);

comment on table public.post_link_checks is
  'Esito del controllo dei link delle fonti di un articolo. Scrive solo il server (service_role).';

create or replace function private.post_link_checks_before_insert()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.content_hash := coalesce(private.post_content_hash(new.post_id), '');
  new.created_at := now();
  return new;
end;
$$;

create trigger post_link_checks_insert
  before insert on public.post_link_checks
  for each row execute function private.post_link_checks_before_insert();

alter table public.post_link_checks enable row level security;

create policy "post_link_checks: lettura autore o revisore" on public.post_link_checks
  for select to authenticated
  using (
    (select private.is_reviewer())
    or exists (
      select 1 from public.posts p
      where p.id = post_id and p.author_id = (select private.current_author_id())
    )
  );

revoke all on public.post_link_checks from anon, authenticated;
grant select on public.post_link_checks to authenticated;
grant select, insert on public.post_link_checks to service_role;

-- 5. Fonti deboli nel primo filtro IA ---------------------------------------

alter table public.post_ai_checks
  add column weak_sources jsonb not null default '[]'::jsonb;
