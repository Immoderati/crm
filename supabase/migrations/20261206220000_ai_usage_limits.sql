-- Consumi e limiti dell'IA (Mistral): niente sorprese di spesa.
--
-- 1. ai_settings: una sola riga con i limiti e i prezzi stimati, che
--    l'amministratore cambia dalla pagina "Consumi IA".
--    - limiti giornalieri per persona: controlli (primo filtro), revisioni
--      assistite, minuti di dettatura;
--    - tetto mensile per tutta la redazione in euro (0 = IA in pausa).
--    ai_model_prices: prezzo stimato di ogni modello (euro per milione di
--    token in entrata e in uscita, euro al minuto di audio); la riga '*' vale
--    per i modelli non in elenco. Il revisore usa un modello più potente (e
--    più caro) dell'autore: ogni uso si paga al prezzo del suo modello.
--    Sono stime: la fattura vera è su Mistral.
-- 2. ai_usage: una riga per ogni uso dell'IA (chi, funzione, articolo, token,
--    secondi di audio, costo stimato, esito). Anche le richieste bloccate dai
--    limiti restano scritte (status 'blocked'), così l'admin le vede.
-- 3. ai_usage_start / ai_usage_finish: le chiama SOLO il server con la chiave
--    segreta (service_role). start controlla i limiti e, se si può, apre la
--    riga; finish scrive token e costo. Gli utenti non possono scrivere né
--    cancellare i consumi: possono solo leggere i propri (l'admin tutti).
-- Giorni e mesi si contano all'ora italiana (Europe/Rome).

create table public.ai_settings (
  id boolean primary key default true check (id),
  daily_checks integer not null default 40 check (daily_checks >= 0),
  daily_reviews integer not null default 20 check (daily_reviews >= 0),
  daily_dictation_minutes integer not null default 30 check (daily_dictation_minutes >= 0),
  monthly_cap_eur numeric(10, 2) not null default 20 check (monthly_cap_eur >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);

comment on table public.ai_settings is
  'Limiti dell''IA (una sola riga): giornalieri per persona e tetto mensile in euro.';

insert into public.ai_settings (id) values (true);

alter table public.ai_settings enable row level security;

create policy "ai_settings: lettura admin" on public.ai_settings
  for select to authenticated using ((select private.is_admin()));
create policy "ai_settings: modifica admin" on public.ai_settings
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

revoke all on public.ai_settings from anon, authenticated;
grant select on public.ai_settings to authenticated;
grant update (daily_checks, daily_reviews, daily_dictation_minutes, monthly_cap_eur)
  on public.ai_settings to authenticated;
grant select on public.ai_settings to service_role;

-- Chi ha cambiato i limiti e quando: lo scrive il database.
create or replace function private.ai_settings_before_update()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

create trigger ai_settings_before_update
  before update on public.ai_settings
  for each row execute function private.ai_settings_before_update();

create table public.ai_model_prices (
  model text primary key check (length(model) between 1 and 100),
  input_eur numeric(10, 4) not null default 0 check (input_eur >= 0),
  output_eur numeric(10, 4) not null default 0 check (output_eur >= 0),
  audio_minute_eur numeric(10, 4) not null default 0 check (audio_minute_eur >= 0),
  updated_at timestamptz not null default now()
);

comment on table public.ai_model_prices is
  'Prezzi stimati per modello IA, in euro: per milione di token (entrata, uscita) e al minuto di audio. La riga * vale per gli altri modelli.';

-- Listino Mistral di dicembre 2026 (in dollari, usati come euro: stima per
-- eccesso). La riga '*' è volutamente cara: un modello sconosciuto non deve
-- far sembrare la spesa più bassa del vero.
insert into public.ai_model_prices (model, input_eur, output_eur, audio_minute_eur) values
  ('mistral-medium-latest', 1.50, 7.50, 0),
  ('mistral-large-latest', 0.70, 2.10, 0),
  ('voxtral-mini-transcribe-3', 0, 0, 0.003),
  ('*', 2.00, 8.00, 0.006);

alter table public.ai_model_prices enable row level security;

create policy "ai_model_prices: lettura admin" on public.ai_model_prices
  for select to authenticated using ((select private.is_admin()));
create policy "ai_model_prices: inserimento admin" on public.ai_model_prices
  for insert to authenticated with check ((select private.is_admin()));
create policy "ai_model_prices: modifica admin" on public.ai_model_prices
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "ai_model_prices: eliminazione admin" on public.ai_model_prices
  for delete to authenticated using ((select private.is_admin()) and model <> '*');

revoke all on public.ai_model_prices from anon, authenticated;
grant select, insert, update, delete on public.ai_model_prices to authenticated;
grant select on public.ai_model_prices to service_role;

create or replace function private.ai_model_prices_before_write()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.model := trim(new.model);
  new.updated_at := now();
  return new;
end;
$$;

create trigger ai_model_prices_before_write
  before insert or update on public.ai_model_prices
  for each row execute function private.ai_model_prices_before_write();

create table public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete set null,
  feature text not null check (feature in ('controllo', 'revisione', 'dettatura')),
  post_id bigint references public.posts (id) on delete set null,
  status text not null default 'started' check (status in ('started', 'ok', 'error', 'blocked')),
  model text not null default '',
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  audio_seconds numeric(10, 1) not null default 0 check (audio_seconds >= 0),
  cost_eur numeric(12, 6) not null default 0 check (cost_eur >= 0),
  note text not null default '',
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

comment on table public.ai_usage is
  'Registro dei consumi IA: una riga per ogni uso (anche quelli bloccati dai limiti). Scrive solo il server.';

create index ai_usage_created_at_idx on public.ai_usage (created_at desc);
create index ai_usage_user_day_idx on public.ai_usage (user_id, feature, created_at desc);

alter table public.ai_usage enable row level security;

create policy "ai_usage: lettura propri o admin" on public.ai_usage
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

revoke all on public.ai_usage from anon, authenticated;
grant select on public.ai_usage to authenticated;
grant select on public.ai_usage to service_role;

-- Inizio del giorno e del mese di oggi, all'ora italiana.
create or replace function private.rome_day_start()
returns timestamptz language sql stable set search_path = ''
as $$ select date_trunc('day', now() at time zone 'Europe/Rome') at time zone 'Europe/Rome' $$;

create or replace function private.rome_month_start()
returns timestamptz language sql stable set search_path = ''
as $$ select date_trunc('month', now() at time zone 'Europe/Rome') at time zone 'Europe/Rome' $$;

-- Prima di chiamare l'IA. Restituisce {"ok": true, "id": ...} oppure
-- {"ok": false, "message": "..."} con il motivo in italiano semplice.
-- Non solleva errori: così la richiesta bloccata resta nel registro.
create or replace function public.ai_usage_start(p_user uuid, p_feature text, p_post_id bigint default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  s public.ai_settings;
  v_spent numeric;
  v_used numeric;
  v_message text;
  v_id bigint;
begin
  if p_feature not in ('controllo', 'revisione', 'dettatura') then
    raise exception 'Funzione IA sconosciuta.';
  end if;
  -- Una richiesta alla volta: due clic insieme non superano il limite.
  perform pg_advisory_xact_lock(hashtext('immoderati.ai_usage'));

  select * into s from public.ai_settings where id;

  select coalesce(sum(cost_eur), 0) into v_spent
    from public.ai_usage where created_at >= private.rome_month_start();

  if s.monthly_cap_eur <= 0 then
    v_message := 'Le funzioni IA sono in pausa: l''amministratore ha messo a zero il tetto di spesa mensile.';
  elsif v_spent >= s.monthly_cap_eur then
    v_message := format(
      'Le funzioni IA sono in pausa fino a fine mese: la redazione ha raggiunto il tetto di spesa mensile (%s euro). Avvisa l''amministratore.',
      to_char(s.monthly_cap_eur, 'FM999990.00'));
  elsif p_feature = 'controllo' then
    select count(*) into v_used from public.ai_usage
      where user_id = p_user and feature = 'controllo' and status <> 'blocked'
        and created_at >= private.rome_day_start();
    if v_used >= s.daily_checks then
      v_message := format(
        'Hai usato tutti i controlli IA di oggi (%s). Riprova domani, oppure chiedi all''amministratore di alzare il limite.',
        s.daily_checks);
    end if;
  elsif p_feature = 'revisione' then
    select count(*) into v_used from public.ai_usage
      where user_id = p_user and feature = 'revisione' and status <> 'blocked'
        and created_at >= private.rome_day_start();
    if v_used >= s.daily_reviews then
      v_message := format(
        'Hai usato tutte le revisioni assistite di oggi (%s). Riprova domani, oppure chiedi all''amministratore di alzare il limite.',
        s.daily_reviews);
    end if;
  else
    select coalesce(sum(audio_seconds), 0) into v_used from public.ai_usage
      where user_id = p_user and feature = 'dettatura' and status <> 'blocked'
        and created_at >= private.rome_day_start();
    if v_used >= s.daily_dictation_minutes * 60 then
      v_message := format(
        'Hai usato tutti i minuti di dettatura di oggi (%s). Puoi continuare a scrivere a mano; domani la dettatura torna disponibile.',
        s.daily_dictation_minutes);
    end if;
  end if;

  if v_message is not null then
    insert into public.ai_usage (user_id, feature, post_id, status, note, finished_at)
      values (p_user, p_feature, p_post_id, 'blocked', v_message, now());
    return jsonb_build_object('ok', false, 'message', v_message);
  end if;

  insert into public.ai_usage (user_id, feature, post_id)
    values (p_user, p_feature, p_post_id)
    returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- Dopo la chiamata: token, secondi di audio, esito. Il costo lo calcola il
-- database con il prezzo attuale del modello usato (o della riga '*'). Si chiude una riga una volta sola.
create or replace function public.ai_usage_finish(
  p_id bigint,
  p_ok boolean,
  p_model text default '',
  p_input_tokens integer default 0,
  p_output_tokens integer default 0,
  p_audio_seconds numeric default 0,
  p_note text default ''
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  pr public.ai_model_prices;
begin
  select * into pr from public.ai_model_prices
    where model = trim(coalesce(p_model, '')) or model = '*'
    order by (model = '*') limit 1;
  update public.ai_usage set
    status = case when p_ok then 'ok' else 'error' end,
    model = left(coalesce(p_model, ''), 100),
    input_tokens = greatest(coalesce(p_input_tokens, 0), 0),
    output_tokens = greatest(coalesce(p_output_tokens, 0), 0),
    audio_seconds = greatest(coalesce(p_audio_seconds, 0), 0),
    cost_eur = coalesce(
      greatest(coalesce(p_input_tokens, 0), 0) * pr.input_eur / 1000000
      + greatest(coalesce(p_output_tokens, 0), 0) * pr.output_eur / 1000000
      + greatest(coalesce(p_audio_seconds, 0), 0) / 60 * pr.audio_minute_eur, 0),
    note = left(coalesce(p_note, ''), 500),
    finished_at = now()
  where id = p_id and status = 'started';
end;
$$;

revoke all on function public.ai_usage_start(uuid, text, bigint) from public, anon, authenticated;
revoke all on function public.ai_usage_finish(bigint, boolean, text, integer, integer, numeric, text) from public, anon, authenticated;
grant execute on function public.ai_usage_start(uuid, text, bigint) to service_role;
grant execute on function public.ai_usage_finish(bigint, boolean, text, integer, integer, numeric, text) to service_role;
revoke all on function private.rome_day_start() from public;
revoke all on function private.rome_month_start() from public;
grant execute on function private.rome_day_start() to authenticated, service_role;
grant execute on function private.rome_month_start() to authenticated, service_role;

-- Riepilogo per la pagina "Consumi IA" (solo admin): totali del mese e di
-- oggi, una riga per persona nel mese, ultimi 50 usi.
create or replace function public.admin_ai_usage_report()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_month timestamptz := private.rome_month_start();
  v_day timestamptz := private.rome_day_start();
begin
  if not private.is_admin() then
    raise exception 'Solo un amministratore vede i consumi dell''IA.';
  end if;
  return jsonb_build_object(
    'month_cost', (select coalesce(sum(cost_eur), 0) from public.ai_usage where created_at >= v_month),
    'day_cost', (select coalesce(sum(cost_eur), 0) from public.ai_usage where created_at >= v_day),
    'month_calls', (select count(*) from public.ai_usage where created_at >= v_month and status <> 'blocked'),
    'month_blocked', (select count(*) from public.ai_usage where created_at >= v_month and status = 'blocked'),
    'month_errors', (select count(*) from public.ai_usage where created_at >= v_month and status = 'error'),
    'by_feature', coalesce((
      select jsonb_object_agg(f.feature, jsonb_build_object('calls', f.calls, 'cost_eur', f.cost_eur))
      from (
        select feature, count(*) filter (where status <> 'blocked') as calls, coalesce(sum(cost_eur), 0) as cost_eur
        from public.ai_usage where created_at >= v_month group by feature
      ) f
    ), '{}'::jsonb),
    'per_user', coalesce((
      select jsonb_agg(r order by r.cost_eur desc, r.name)
      from (
        select
          u.user_id,
          coalesce(nullif(p.display_name, ''), au.email, 'Account eliminato') as name,
          count(*) filter (where u.feature = 'controllo' and u.status <> 'blocked') as checks,
          count(*) filter (where u.feature = 'revisione' and u.status <> 'blocked') as reviews,
          round(coalesce(sum(u.audio_seconds) filter (where u.feature = 'dettatura'), 0) / 60, 1) as dictation_minutes,
          count(*) filter (where u.feature = 'controllo' and u.status <> 'blocked' and u.created_at >= v_day) as checks_today,
          count(*) filter (where u.feature = 'revisione' and u.status <> 'blocked' and u.created_at >= v_day) as reviews_today,
          round(coalesce(sum(u.audio_seconds) filter (where u.feature = 'dettatura' and u.created_at >= v_day), 0) / 60, 1) as dictation_minutes_today,
          coalesce(sum(u.input_tokens + u.output_tokens), 0) as tokens,
          count(*) filter (where u.status = 'blocked') as blocked,
          coalesce(sum(u.cost_eur), 0) as cost_eur
        from public.ai_usage u
        left join public.profiles p on p.id = u.user_id
        left join auth.users au on au.id = u.user_id
        where u.created_at >= v_month
        group by u.user_id, p.display_name, au.email
      ) r
    ), '[]'::jsonb),
    'latest', coalesce((
      select jsonb_agg(l order by l.created_at desc)
      from (
        select
          u.id, u.created_at, u.feature, u.status, u.model, u.post_id,
          u.input_tokens, u.output_tokens, u.audio_seconds, u.cost_eur, u.note,
          coalesce(nullif(p.display_name, ''), au.email, 'Account eliminato') as name
        from public.ai_usage u
        left join public.profiles p on p.id = u.user_id
        left join auth.users au on au.id = u.user_id
        order by u.created_at desc, u.id desc
        limit 50
      ) l
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_ai_usage_report() from public, anon;
grant execute on function public.admin_ai_usage_report() to authenticated;
