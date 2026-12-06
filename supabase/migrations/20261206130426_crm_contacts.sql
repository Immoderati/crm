-- Primo modulo CRM: contatti.
create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  first_name text not null default '',
  last_name text not null default '',
  email text,
  phone text,
  company text,
  notes text,
  -- Collegamenti facoltativi al vecchio WordPress (autore o commentatore importato)
  legacy_author_id bigint references public.authors (id) on delete set null,
  owner_id uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint contacts_has_name_or_email check (
    length(trim(first_name || last_name)) > 0 or email is not null
  )
);
create index contacts_owner_idx on public.contacts (owner_id);
create index contacts_legacy_author_idx on public.contacts (legacy_author_id);
create index contacts_name_idx on public.contacts (last_name, first_name);
create unique index contacts_email_unique_idx on public.contacts (lower(email)) where email is not null;

create trigger contacts_set_updated_at
  before update on public.contacts
  for each row execute function private.set_updated_at();

alter table public.contacts enable row level security;

-- CRM condiviso: tutto lo staff vede e modifica tutti i contatti; eliminano solo gli admin.
create policy "contacts: lettura staff" on public.contacts
  for select to authenticated using ((select private.is_staff()));
create policy "contacts: inserimento staff" on public.contacts
  for insert to authenticated with check ((select private.is_staff()));
create policy "contacts: modifica staff" on public.contacts
  for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
create policy "contacts: eliminazione admin" on public.contacts
  for delete to authenticated using ((select private.is_admin()));
