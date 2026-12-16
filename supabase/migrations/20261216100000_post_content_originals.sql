-- Copia del testo originale degli articoli importati da WordPress.
-- La pulizia dell'HTML (scripts/clean-wordpress-content.mjs) riscrive
-- posts.content in testo semplice, nel formato del CRM. Prima di farlo salva qui
-- il testo com'era, così si può annullare. Una riga per articolo; non si
-- sovrascrive mai (la copia resta quella del primo giro).
-- Sta nello schema private e non ha permessi per i ruoli dell'app: la leggono
-- solo lo script (superutente) e chi ha accesso diretto al database.

create table if not exists private.post_content_originals (
  post_id bigint primary key references public.posts (id) on delete cascade,
  content text not null,
  saved_at timestamptz not null default now()
);

alter table private.post_content_originals enable row level security;
revoke all on private.post_content_originals from public, anon, authenticated;
