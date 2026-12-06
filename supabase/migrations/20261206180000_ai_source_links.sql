-- "Aggiungi link": quando il primo filtro segnala una fonte mancante, l'autore
-- incolla il link sotto la frase. Il link finisce nel testo dell'articolo,
-- subito dopo la frase, e resta salvato anche qui come fonte strutturata,
-- legata alla segnalazione: { "f1": { "url": "...", "label": "...", "added_at": "..." } }.
-- La segnalazione risulta sistemata in decisions: { "f1": "source_added" }.
-- L'IA non scrive mai fonti: qui ci sono solo link incollati dall'autore.

alter table public.post_ai_checks
  add column if not exists source_links jsonb not null default '{}'::jsonb;

-- L'autore può aggiornare le sue scelte e i link delle fonti (le regole RLS
-- "scelte autore" restano: solo sulle sue bozze).
grant update (source_links) on public.post_ai_checks to authenticated;
