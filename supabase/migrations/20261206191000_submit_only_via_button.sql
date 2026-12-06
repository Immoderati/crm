-- Mandare in revisione solo con "Manda in revisione" (funzione submit_post).
-- Prima un autore poteva cambiare da solo posts.status da 'draft' a
-- 'pending' con una chiamata diretta al database, saltando il primo filtro
-- IA e lo storico. Ora submit_post accende un segnale valido solo dentro la
-- sua transazione, e questo trigger rifiuta il passaggio senza il segnale.
-- Gli amministratori e il sistema (auth.uid() nullo) restano liberi.

create or replace function private.posts_submit_guard()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if old.status = 'draft' and new.status = 'pending'
     and auth.uid() is not null
     and not private.is_admin()
     and coalesce(current_setting('immoderati.submit_post', true), '') <> 'on' then
    raise exception 'Per mandare un articolo in revisione usa il pulsante "Manda in revisione".';
  end if;
  return new;
end;
$$;

create trigger posts_submit_guard
  before update of status on public.posts
  for each row execute function private.posts_submit_guard();

-- Stessa funzione di prima (20261206170000), più il segnale.
create or replace function public.submit_post(p_post_id bigint)
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  last_verdict public.ai_check_verdict;
begin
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
