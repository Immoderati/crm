-- Prezzi dei modelli Mistral 5 (anteprima, 17/12/2026) e correzione di Voxtral,
-- dal listino ufficiale (dollari usati come euro, stima per eccesso).
-- Flash 0,21/0,60 e Nano 0,105/0,30 per milione di token; Voxtral Mini
-- Transcribe 3: 0,0035 al minuto. I nomi senza "-0-" e con "-0-" sono due
-- scritture dello stesso modello nelle fonti: si coprono entrambe.
insert into public.ai_model_prices (model, input_eur, output_eur, audio_minute_eur) values
  ('mistral-5-flash', 0.21, 0.60, 0),
  ('mistral-5-0-flash', 0.21, 0.60, 0),
  ('mistral-5-nano', 0.105, 0.30, 0),
  ('mistral-5-0-nano', 0.105, 0.30, 0)
on conflict (model) do update
  set input_eur = excluded.input_eur, output_eur = excluded.output_eur,
      audio_minute_eur = excluded.audio_minute_eur, updated_at = now();

update public.ai_model_prices
   set audio_minute_eur = 0.0035, updated_at = now()
 where model = 'voxtral-mini-transcribe-3';
