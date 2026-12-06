-- Profili utente del CRM, collegati a Supabase Auth, e ruoli.
-- Ruoli: 'pending' (registrato, in attesa), 'staff' (usa il CRM), 'admin' (gestisce tutto).

create schema if not exists private;

create type public.app_role as enum ('pending', 'staff', 'admin');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  role public.app_role not null default 'pending',
  -- Collegamento facoltativo all'utente del vecchio WordPress (wp_users.ID)
  legacy_author_id bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Funzioni di supporto nello schema "private", non esposto dalle API.
create or replace function private.current_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = (select auth.uid());
$$;

create or replace function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.current_role() in ('staff', 'admin'), false);
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.current_role() = 'admin', false);
$$;

grant usage on schema private to authenticated, anon;
grant execute on function private.current_role(), private.is_staff(), private.is_admin() to authenticated, anon;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- Crea il profilo quando un utente si registra.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Ognuno vede il proprio profilo; lo staff vede tutti i profili.
create policy "profiles: lettura propria o staff"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_staff()));

-- Ognuno può cambiare il proprio nome, non il ruolo; l'admin può cambiare tutto.
create policy "profiles: modifica propria"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()) and role = (select private.current_role()));

create policy "profiles: modifica admin"
  on public.profiles for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));
