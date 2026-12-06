-- Primo filtro IA: i controlli li scrive SOLO il server.
-- Prima l'autore, con la sua sessione, poteva inserire o modificare righe di
-- post_ai_checks (verdetto compreso): con chiamate dirette alle API poteva
-- scriversi un "pass" falso e saltare il filtro.
-- Ora l'app salva i controlli e le scelte dell'autore con la chiave segreta di
-- Supabase (ruolo service_role, solo lato server, mai nel browser), dopo aver
-- verificato che l'articolo è una bozza dell'utente. Gli utenti possono solo
-- leggere. submit_post non cambia: si fida del verdetto perché ora lo scrive
-- solo il server.

drop policy if exists "post_ai_checks: inserimento autore" on public.post_ai_checks;
drop policy if exists "post_ai_checks: scelte autore" on public.post_ai_checks;
drop policy if exists "post_ai_checks: gestione admin" on public.post_ai_checks;

revoke insert, update, delete, truncate on public.post_ai_checks from authenticated, anon;
grant select, insert, update on public.post_ai_checks to service_role;
-- Il trigger qui sotto gira con i permessi di chi scrive (il server).
grant usage on schema private to service_role;
grant execute on function private.post_content_hash(bigint) to service_role;

-- Un controllo si salva solo su una bozza (difesa in più, vale anche per il
-- server). L'impronta del testo resta calcolata dal database.
create or replace function private.post_ai_checks_before_insert()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if not exists (select 1 from public.posts p where p.id = new.post_id and p.status = 'draft') then
    raise exception 'Il controllo automatico si fa solo sulle bozze.';
  end if;
  new.content_hash := coalesce(private.post_content_hash(new.post_id), '');
  new.created_at := now();
  if auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  return new;
end;
$$;
