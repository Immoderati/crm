-- Articolo del giorno: fino a 5 tentativi al giorno (erano 3).
-- Il primo giro vero (2026-12-17) ne ha usati tre senza produrre l'articolo
-- (scelta del tema troncata, poi due scritture troppo lunghe): servono più
-- tentativi per riprovare dopo una correzione. Il tetto mensile resta il
-- limite vero di spesa.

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
    -- massimo 5 tentativi al giorno (uno normale e quattro per riprovare).
    select count(*) into v_used from public.ai_usage
      where feature = 'articolo_giornaliero' and status <> 'blocked'
        and created_at >= private.rome_day_start();
    if v_used >= 5 then
      v_message := 'L''articolo del giorno è già stato tentato 5 volte oggi. Riprova domani.';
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
