-- Pannello "Il mio profilo": nome e cognome separati.
-- display_name resta il nome mostrato ovunque (compatibile WordPress) e viene
-- ricalcolato da nome + cognome quando la persona li cambia.

alter table public.profiles
  add column if not exists first_name text,
  add column if not exists last_name text;

-- Cambia nome e cognome dell'utente corrente e aggiorna il nome mostrato,
-- anche sull'autore collegato (così gli articoli mostrano il nome nuovo).
create or replace function public.update_my_profile(p_first_name text, p_last_name text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  first text := nullif(btrim(coalesce(p_first_name, '')), '');
  last text := nullif(btrim(coalesce(p_last_name, '')), '');
  shown text := nullif(btrim(concat_ws(' ', first, last)), '');
begin
  if uid is null then
    raise exception 'Accesso richiesto.';
  end if;
  if shown is null then
    raise exception 'Scrivi almeno il nome o il cognome.';
  end if;
  if length(shown) > 120 then
    raise exception 'Nome e cognome sono troppo lunghi.';
  end if;

  update public.profiles
  set first_name = first, last_name = last, display_name = shown
  where id = uid;

  update public.authors set display_name = shown where profile_id = uid;
end;
$$;

revoke execute on function public.update_my_profile(text, text) from public, anon;
grant execute on function public.update_my_profile(text, text) to authenticated;

-- Quando una persona conferma una nuova email, aggiorna anche l'autore collegato.
create or replace function private.sync_author_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.authors set email = new.email where profile_id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function private.sync_author_email();
