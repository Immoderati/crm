-- "Trasforma in articolo" (modalità appunti).
-- L'autore che ha dettato o scritto ragionamenti sparsi può chiedere all'IA di
-- trasformarli in una bozza di articolo. È una funzione separata dal primo
-- filtro: parte solo quando l'autore la sceglie, mostra prima un'anteprima e
-- cambia il testo solo se l'autore sceglie "Usa questa bozza". Gli appunti
-- originali restano salvati qui e si possono rimettere ("Annulla").
--
-- 1. post_transforms: una riga per ogni trasformazione (appunti originali,
--    bozza proposta, segni da completare, fatti nuovi trovati dal server).
--    Scrive solo il server (service_role), dopo aver verificato che
--    l'articolo è una bozza dell'utente. Leggono l'autore dell'articolo e i
--    revisori (il revisore vede che l'articolo nasce da appunti).
-- 2. Consumi: nuova funzione 'trasformazione' nel registro ai_usage, con un
--    limite giornaliero per persona (ai_settings.daily_transforms).
-- 3. submit_post rifiuta un articolo che contiene ancora i segni lasciati
--    dalla trasformazione ("[da verificare: ...]", "[manca un dato: ...]",
--    "[fonte da aggiungere: ...]").

-- 1. Trasformazioni ------------------------------------------------------------

create table public.post_transforms (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  -- proposed = anteprima, applied = usata, discarded = scartata,
  -- reverted = usata e poi annullata (appunti rimessi).
  status text not null default 'proposed'
    check (status in ('proposed', 'applied', 'discarded', 'reverted')),
  model text not null default '',
  length text not null default 'normale' check (length in ('breve', 'normale', 'completo')),
  author_note text not null default '' check (length(author_note) <= 1000),
  -- Gli appunti come erano prima della trasformazione.
  notes_title text not null default '',
  notes_excerpt text not null default '',
  notes_content text not null default '',
  notes_hash text not null default '',
  -- La bozza proposta dall'IA.
  draft_title text not null default '',
  draft_excerpt text not null default '',
  draft_content text not null default '',
  -- [{ tipo, testo }]: i segni da completare lasciati nel testo.
  placeholders jsonb not null default '[]'::jsonb check (jsonb_typeof(placeholders) = 'array'),
  -- [testo]: cosa ha fatto l'IA, in breve.
  done jsonb not null default '[]'::jsonb check (jsonb_typeof(done) = 'array'),
  -- [testo]: idee degli appunti che la bozza non usa.
  unused jsonb not null default '[]'::jsonb check (jsonb_typeof(unused) = 'array'),
  -- [{ tipo, testo }]: numeri o nomi della bozza che non sono negli appunti
  -- (li trova il server, non l'IA).
  new_facts jsonb not null default '[]'::jsonb check (jsonb_typeof(new_facts) = 'array'),
  applied_at timestamptz,
  reverted_at timestamptz
);

comment on table public.post_transforms is
  'Trasformazioni "da appunti ad articolo": appunti originali, bozza proposta, esito. Scrive solo il server.';

create index post_transforms_post_idx on public.post_transforms (post_id, id desc);
create index post_transforms_created_by_idx on public.post_transforms (created_by);

-- Una trasformazione nasce solo su una bozza (difesa in più, vale anche per
-- il server).
create or replace function private.post_transforms_before_insert()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if not exists (select 1 from public.posts p where p.id = new.post_id and p.status = 'draft') then
    raise exception 'Gli appunti si trasformano solo nelle bozze.';
  end if;
  new.created_at := now();
  return new;
end;
$$;

create trigger post_transforms_insert
  before insert on public.post_transforms
  for each row execute function private.post_transforms_before_insert();

alter table public.post_transforms enable row level security;

create policy "post_transforms: lettura autore o revisore" on public.post_transforms
  for select to authenticated
  using (
    (select private.is_reviewer())
    or exists (
      select 1 from public.posts p
      where p.id = post_id and p.author_id = (select private.current_author_id())
    )
  );

create policy "2FA richiesta" on public.post_transforms as restrictive for all to authenticated
  using ((select private.mfa_ok())) with check ((select private.mfa_ok()));

revoke all on public.post_transforms from anon, authenticated;
grant select on public.post_transforms to authenticated;
grant select, insert, update on public.post_transforms to service_role;

-- 2. Consumi e limiti ------------------------------------------------------------

alter table public.ai_settings
  add column daily_transforms integer not null default 10 check (daily_transforms >= 0);
grant update (daily_transforms) on public.ai_settings to authenticated;

alter table public.ai_usage drop constraint ai_usage_feature_check;
alter table public.ai_usage add constraint ai_usage_feature_check
  check (feature in ('controllo', 'revisione', 'dettatura', 'trasformazione'));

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
  if p_feature not in ('controllo', 'revisione', 'dettatura', 'trasformazione') then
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

-- Quante trasformazioni restano oggi alla persona (per la finestra di
-- conferma). Ognuno chiede solo per sé.
create or replace function public.my_transforms_left()
returns integer language sql stable security definer set search_path = ''
as $$
  select greatest(
    (select daily_transforms from public.ai_settings where id)
    - (select count(*) from public.ai_usage
        where user_id = auth.uid() and feature = 'trasformazione' and status <> 'blocked'
          and created_at >= private.rome_day_start())::integer,
    0)
  where private.is_writer();
$$;

revoke all on function public.my_transforms_left() from public, anon;
grant execute on function public.my_transforms_left() to authenticated;

-- 3. Segni da completare ------------------------------------------------------

-- true se il testo contiene ancora un segno lasciato dalla trasformazione.
-- Stessa regola di PLACEHOLDER_RE in src/lib/ai/transform-text.ts.
create or replace function private.has_transform_placeholders(p_post_id bigint)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(title, '') || chr(10) || coalesce(excerpt, '') || chr(10) || coalesce(content, '')
         ~* '\[(da verificare|manca un dato|fonte da aggiungere)[^]]*\]'
  from public.posts where id = p_post_id;
$$;

revoke all on function private.has_transform_placeholders(bigint) from public;
grant execute on function private.has_transform_placeholders(bigint) to authenticated, service_role;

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

  if coalesce(private.has_transform_placeholders(p_post_id), false) then
    raise exception 'Nel testo ci sono ancora punti da completare, come "[da verificare: ...]": sostituiscili con il dato o la fonte, oppure togli la frase.';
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

revoke execute on function public.submit_post(bigint) from public, anon;
grant execute on function public.submit_post(bigint) to authenticated;
