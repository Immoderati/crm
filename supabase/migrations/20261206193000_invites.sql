-- Inviti: un amministratore crea un link personale, con il ruolo già deciso.
-- Il link vale 48 ore e una volta sola. Nel database c'è solo l'impronta
-- (sha256) del codice, mai il codice in chiaro.

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  role public.app_role not null check (role <> 'pending'),
  invitee_name text,
  invitee_email text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '48 hours'
);

alter table public.invites enable row level security;

create policy "invites: lettura admin"
  on public.invites for select to authenticated
  using ((select private.is_admin()));

create policy "invites: eliminazione admin"
  on public.invites for delete to authenticated
  using ((select private.is_admin()));

-- Chi ha invitato chi.
alter table public.profiles
  add column if not exists invited_by uuid references public.profiles (id) on delete set null;

create or replace function private.invite_hash(p_token text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
$$;

-- Gli inviti scaduti non valgono più: vengono cancellati.
create or replace function private.purge_expired_invites()
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  delete from public.invites where expires_at <= now();
$$;

-- Crea un invito e restituisce il codice in chiaro (solo questa volta).
create or replace function public.admin_create_invite(p_role public.app_role, p_name text, p_email text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  token text;
  name text := nullif(btrim(coalesce(p_name, '')), '');
  mail text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  if not private.is_admin() then
    raise exception 'Solo un amministratore può invitare.';
  end if;
  if p_role is null or p_role = 'pending' then
    raise exception 'Scegli il ruolo della persona invitata.';
  end if;
  if name is null then
    raise exception 'Scrivi il nome della persona che inviti.';
  end if;
  if length(name) > 120 then
    raise exception 'Il nome è troppo lungo.';
  end if;
  if mail is not null and mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'L''email non è valida.';
  end if;

  perform private.purge_expired_invites();

  token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.invites (token_hash, role, invitee_name, invitee_email, created_by)
  values (private.invite_hash(token), p_role, name, mail, auth.uid());
  return token;
end;
$$;

revoke execute on function public.admin_create_invite(public.app_role, text, text) from public, anon;
grant execute on function public.admin_create_invite(public.app_role, text, text) to authenticated;

-- Elenco degli inviti ancora validi (prima cancella quelli scaduti).
create or replace function public.admin_list_invites()
returns table (
  id uuid,
  role public.app_role,
  invitee_name text,
  invitee_email text,
  created_by_name text,
  created_at timestamptz,
  expires_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Solo un amministratore può vedere gli inviti.';
  end if;
  perform private.purge_expired_invites();
  return query
    select i.id, i.role, i.invitee_name, i.invitee_email, p.display_name, i.created_at, i.expires_at
    from public.invites i
    left join public.profiles p on p.id = i.created_by
    order by i.created_at desc;
end;
$$;

revoke execute on function public.admin_list_invites() from public, anon;
grant execute on function public.admin_list_invites() to authenticated;

-- Dati di un invito valido, per la pagina che apre l'invitato (anche senza accesso).
create or replace function public.invite_info(p_token text)
returns table (role public.app_role, invitee_name text, invitee_email text, invited_by_name text, expires_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select i.role, i.invitee_name, i.invitee_email, p.display_name, i.expires_at
  from public.invites i
  left join public.profiles p on p.id = i.created_by
  where i.token_hash = private.invite_hash(p_token)
    and i.expires_at > now();
$$;

revoke execute on function public.invite_info(text) from public;
grant execute on function public.invite_info(text) to anon, authenticated;

-- Creazione del profilo: con un invito valido la persona riceve subito il
-- ruolo deciso dall'amministratore e l'invito viene consumato. Un invito
-- scaduto, già usato o per un'altra email blocca la creazione dell'account.
-- Senza invito (registrazione dalle API) il profilo resta "In attesa".
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  token text := nullif(meta ->> 'invite_token', '');
  inv public.invites%rowtype;
  first text := nullif(btrim(coalesce(meta ->> 'first_name', '')), '');
  last text := nullif(btrim(coalesce(meta ->> 'last_name', '')), '');
  shown text := coalesce(
    nullif(btrim(concat_ws(' ', first, last)), ''),
    nullif(btrim(coalesce(meta ->> 'display_name', '')), ''),
    split_part(new.email, '@', 1)
  );
begin
  if token is not null then
    select * into inv
    from public.invites
    where token_hash = private.invite_hash(token)
      and expires_at > now()
    for update;
    if not found then
      raise exception 'Invito non valido o scaduto.';
    end if;
    if inv.invitee_email is not null and lower(inv.invitee_email) <> lower(coalesce(new.email, '')) then
      raise exception 'Questo invito è per un''altra email.';
    end if;

    insert into public.profiles (id, display_name, first_name, last_name, role, invited_by)
    values (new.id, shown, first, last, inv.role, inv.created_by);
    delete from public.invites where id = inv.id;
    perform private.purge_expired_invites();
  else
    insert into public.profiles (id, display_name, first_name, last_name)
    values (new.id, shown, first, last);
  end if;
  return new;
end;
$$;
