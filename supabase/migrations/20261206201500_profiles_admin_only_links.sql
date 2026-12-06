-- Trovato dai test automatici: un utente poteva cambiare da solo, sul suo
-- profilo, legacy_author_id (il collegamento a un autore del vecchio sito)
-- e invited_by. Con legacy_author_id poteva "prendersi" la firma e gli
-- articoli di un autore storico. Ora questi campi li cambia solo l'admin
-- (o il sistema, senza utente). Nome e cognome restano modificabili.

create or replace function private.profiles_guard_admin_fields()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if auth.uid() is not null
     and not private.is_admin()
     and (new.legacy_author_id is distinct from old.legacy_author_id
          or new.invited_by is distinct from old.invited_by) then
    raise exception 'Solo un amministratore può cambiare questo campo del profilo.';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_admin_fields on public.profiles;
create trigger profiles_guard_admin_fields
  before update on public.profiles
  for each row execute function private.profiles_guard_admin_fields();
