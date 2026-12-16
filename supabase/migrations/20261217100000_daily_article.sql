-- Articolo del giorno scritto dall'IA (cron giornaliero).
--
-- 1. L'IA scrive una bozza al giorno, la mette in revisione e un revisore
--    umano decide: niente si pubblica da solo.
-- 2. Autore "Redazione IA" (riga di `authors` senza account di accesso).
-- 3. `daily_articles`: una riga per tentativo (tema scelto, perché, trend,
--    fonti usate, avvisi per il revisore). Scrive solo il server.
-- 4. `ai_usage` accetta la funzione `articolo_giornaliero`: conta solo il
--    tetto mensile e al massimo 3 tentativi al giorno, senza persona.
-- 5. Il server (service_role) può leggere la linea editoriale, per scrivere
--    l'articolo secondo quella linea.

-- ID alto e fisso: l'import di WordPress usa gli ID originali (1, 2, ...) e
-- non deve scontrarsi con questa riga.
insert into public.authors (id, login, nicename, display_name)
  values (900000000, 'redazione-ia', 'redazione-ia', 'Redazione IA')
  on conflict (login) do nothing;

create table public.daily_articles (
  id bigint generated always as identity primary key,
  day date not null,
  status text not null check (status in ('ok', 'failed')),
  post_id bigint references public.posts (id) on delete set null,
  topic text not null default '',
  reason text not null default '',
  trends jsonb not null default '[]'::jsonb,
  sources jsonb not null default '[]'::jsonb,
  warnings jsonb not null default '[]'::jsonb,
  note text not null default '',
  created_at timestamptz not null default now()
);

-- Un solo articolo riuscito per giorno.
create unique index daily_articles_one_ok_per_day on public.daily_articles (day) where status = 'ok';
create index daily_articles_post_idx on public.daily_articles (post_id);

comment on table public.daily_articles is
  'Articoli del giorno scritti dall''IA: tema, motivo, fonti, avvisi. Scrive solo il server (service_role).';

alter table public.daily_articles enable row level security;

create policy "daily_articles: lettura revisori" on public.daily_articles
  for select to authenticated using ((select private.is_reviewer()));

create policy "2FA richiesta" on public.daily_articles as restrictive for all to authenticated
  using ((select private.mfa_ok())) with check ((select private.mfa_ok()));

revoke all on public.daily_articles from anon, authenticated;
grant select on public.daily_articles to authenticated;
grant select, insert, update on public.daily_articles to service_role;

grant select on public.editorial_guidelines to service_role;

alter table public.ai_usage drop constraint ai_usage_feature_check;
alter table public.ai_usage add constraint ai_usage_feature_check
  check (feature in ('controllo', 'revisione', 'dettatura', 'trasformazione', 'articolo_giornaliero'));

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
  if p_feature not in ('controllo', 'revisione', 'dettatura', 'trasformazione', 'articolo_giornaliero') then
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
  elsif p_feature = 'articolo_giornaliero' then
    -- Articolo del giorno: lavoro della redazione, non di una persona. Al
    -- massimo 3 tentativi al giorno (uno normale e due per riprovare).
    select count(*) into v_used from public.ai_usage
      where feature = 'articolo_giornaliero' and status <> 'blocked'
        and created_at >= private.rome_day_start();
    if v_used >= 3 then
      v_message := 'L''articolo del giorno è già stato tentato 3 volte oggi. Riprova domani.';
    end if;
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
  elsif p_feature = 'trasformazione' then
    select count(*) into v_used from public.ai_usage
      where user_id = p_user and feature = 'trasformazione' and status <> 'blocked'
        and created_at >= private.rome_day_start();
    if v_used >= s.daily_transforms then
      v_message := format(
        'Hai usato tutte le trasformazioni in articolo di oggi (%s). Riprova domani, oppure chiedi all''amministratore di alzare il limite.',
        s.daily_transforms);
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


revoke all on function public.ai_usage_start(uuid, text, bigint) from public, anon, authenticated;
grant execute on function public.ai_usage_start(uuid, text, bigint) to service_role;
