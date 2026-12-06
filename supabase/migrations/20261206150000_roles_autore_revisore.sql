-- Nuovi ruoli per il flusso editoriale.
-- In un file separato: un valore nuovo di un enum non si può usare nella
-- stessa transazione in cui viene aggiunto.
-- 'staff' resta e significa "abilitato solo ai contatti".
alter type public.app_role add value if not exists 'autore' before 'admin';
alter type public.app_role add value if not exists 'revisore' before 'admin';
