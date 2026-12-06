-- Linea editoriale: un documento, scritto dall'amministratore, con la linea
-- della testata e le regole che gli autori devono rispettare.
-- Ogni salvataggio crea una NUOVA versione (le vecchie restano, non si
-- cancellano e non si modificano): la versione attiva è l'ultima.
-- Un salvataggio con testo vuoto vuol dire "nessuna linea editoriale".
--
-- L'IA la legge in due momenti:
--   1. nel primo filtro dell'autore (post_ai_checks): solo avvisi;
--   2. nella revisione assistita del revisore (post_ai_reviews, nuova).
-- Ogni controllo salva l'id della versione usata.

-- 1. Versioni della linea editoriale -----------------------------------------

create table public.editorial_guidelines (
  id bigint generated always as identity primary key,
  content text not null default '' check (char_length(content) <= 20000),
  note text not null default '' check (char_length(note) <= 300),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index editorial_guidelines_created_by_idx on public.editorial_guidelines (created_by);

create or replace function private.editorial_guidelines_before_insert()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.created_at := now();
  if auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  return new;
end;
$$;

create trigger editorial_guidelines_insert
  before insert on public.editorial_guidelines
  for each row execute function private.editorial_guidelines_before_insert();

alter table public.editorial_guidelines enable row level security;

-- La leggono autori, revisori e amministratori.
create policy "editorial_guidelines: lettura redazione" on public.editorial_guidelines
  for select to authenticated
  using ((select private.is_writer()));

-- Solo l'amministratore scrive (aggiunge una versione).
create policy "editorial_guidelines: nuova versione admin" on public.editorial_guidelines
  for insert to authenticated
  with check ((select private.is_admin()));

-- Lo storico non si riscrive: nessuno può modificare o cancellare versioni.
revoke update, delete, truncate on public.editorial_guidelines from authenticated, anon;

-- 2. Primo filtro dell'autore: versione usata e avvisi ------------------------

alter table public.post_ai_checks
  add column if not exists guidelines_version_id bigint
    references public.editorial_guidelines (id) on delete set null,
  add column if not exists guideline_findings jsonb not null default '[]'::jsonb;
create index if not exists post_ai_checks_guidelines_idx on public.post_ai_checks (guidelines_version_id);
-- (L'autore non può modificare queste colonne: resta il "grant update" solo
-- su decisions, verdict, blocking_reasons, source_links.)

-- 3. Revisione assistita (per il revisore) -----------------------------------
--   ok          = report pronto
--   unavailable = IA non attiva (manca la chiave)
--   error       = il servizio IA non ha risposto
-- Il report è solo un aiuto: non cambia lo stato dell'articolo.

create table public.post_ai_reviews (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  content_hash text not null default '',
  guidelines_version_id bigint references public.editorial_guidelines (id) on delete set null,
  status text not null check (status in ('ok', 'unavailable', 'error')),
  model text not null default '',
  summary text not null default '',
  -- [{ campo, frase, regola, regola_trovata, spiegazione, proposta, gravita }]
  violations jsonb not null default '[]'::jsonb,
  -- [{ campo, frase, motivo }]
  to_verify jsonb not null default '[]'::jsonb,
  -- [{ campo, frase, fonte, motivo }]
  weak_sources jsonb not null default '[]'::jsonb,
  error text not null default ''
);
create index post_ai_reviews_post_idx on public.post_ai_reviews (post_id, id desc);
create index post_ai_reviews_created_by_idx on public.post_ai_reviews (created_by);
create index post_ai_reviews_guidelines_idx on public.post_ai_reviews (guidelines_version_id);

create or replace function private.post_ai_reviews_before_insert()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.content_hash := coalesce(private.post_content_hash(new.post_id), '');
  new.created_at := now();
  if auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  return new;
end;
$$;

create trigger post_ai_reviews_insert
  before insert on public.post_ai_reviews
  for each row execute function private.post_ai_reviews_before_insert();

alter table public.post_ai_reviews enable row level security;

-- Solo revisori e amministratori: è uno strumento del revisore.
create policy "post_ai_reviews: lettura revisori" on public.post_ai_reviews
  for select to authenticated
  using ((select private.is_reviewer()));

-- Si chiede solo su articoli in revisione.
create policy "post_ai_reviews: nuova revisori" on public.post_ai_reviews
  for insert to authenticated
  with check (
    (select private.is_reviewer())
    and exists (select 1 from public.posts p where p.id = post_id and p.status = 'pending')
  );

revoke update, truncate on public.post_ai_reviews from authenticated, anon;

create policy "post_ai_reviews: pulizia admin" on public.post_ai_reviews
  for delete to authenticated
  using ((select private.is_admin()));
