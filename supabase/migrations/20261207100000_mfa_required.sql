-- Verifica in due passaggi (2FA) obbligatoria per tutti gli utenti.
-- L'app manda alla pagina del codice chi ha solo la password, ma la regola vera
-- sta qui: con un token "aal1" (solo password) un utente non legge e non
-- scrive nulla, nemmeno chiamando direttamente le API di Supabase.
-- Il sito pubblico (ruolo anon) e il server con la chiave segreta
-- (service_role) non cambiano.

-- true se la richiesta non è di un utente loggato oppure se il suo token ha
-- passato il secondo passaggio (claim "aal" = "aal2").
create or replace function private.mfa_ok()
returns boolean language sql stable set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'role', '') <> 'authenticated'
      or coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;

grant execute on function private.mfa_ok() to anon, authenticated, service_role;

-- Ruolo e autore dell'utente: senza 2FA nessuno (così anche le funzioni
-- "security definer" che controllano il ruolo rifiutano).
create or replace function private.current_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = (select auth.uid()) and private.mfa_ok();
$$;

create or replace function private.current_author_id()
returns bigint language sql stable security definer set search_path = ''
as $$
  select id from public.authors where profile_id = (select auth.uid()) and private.mfa_ok();
$$;

-- Unica funzione "security definer" per utenti che non guarda il ruolo.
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
  if not private.mfa_ok() then
    raise exception 'Serve la verifica in due passaggi.';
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

-- Regola "restrittiva" su ogni tabella di public: si somma (in AND) a tutte
-- le altre. Le tabelle nuove devono averla: lo controlla tests/db/mfa.test.ts.
do $$
declare
  t record;
begin
  for t in
    select c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
  loop
    execute format(
      'create policy "2FA richiesta" on public.%I as restrictive for all to authenticated '
      'using ((select private.mfa_ok())) with check ((select private.mfa_ok()))',
      t.relname
    );
  end loop;
end;
$$;
