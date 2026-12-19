# Categorie e tag degli articoli

Tabelle WordPress-compatibili `terms` (`taxonomy` = `category` o `post_tag`) e
`post_terms` ([dati.md](dati.md)). Dall'import hanno ~43 categorie e ~3800 tag.
Dal 2026-12-19 anche gli articoli nuovi li hanno.

## Scrivere: `set_post_terms`

Migrazione `20261219120000_post_terms_editing.sql`. Funzione
`public.set_post_terms(p_post_id, p_category_ids bigint[], p_tags jsonb)` con
`p_tags = [{name, slug}]`, security definer, **sostituisce** categorie e tag
dell'articolo (altre tassonomie intatte).

- Categorie: devono esistere ed essere `category`; max 3. Tag: max 8, nome 2-60
  caratteri, slug `[a-z0-9-]`; se lo slug esiste si riusa, altrimenti nasce un
  `post_tag` nuovo.
- Chi può: l'autore sulla sua bozza; un revisore sugli articoli `pending` non
  suoi e sulle bozze della Redazione IA (`is_ai_draft`); un admin su tutto; il
  server (senza utente, `service_role`) sempre. `anon` non ha il permesso.
- `terms.count` = articoli **pubblicati**. Lo ricalcolano la funzione e il
  trigger `posts_sync_term_counts` quando un articolo diventa/smette di essere
  pubblicato: menu e sitemap mostrano solo termini con `count > 0`.
- Test: `tests/db/post-terms.test.ts`.

## Editor

`src/components/term-picker.tsx` (client): categorie come caselle, tag come
chip con suggerimenti da `GET /api/termini?q=` (solo autori/revisori/admin,
tag più usati per primi). Il modulo manda `categoria` (id), `tag` (nome) e
`terms_present=1`. In `src/app/articoli/actions.ts` `saveTerms` salva dopo che
`saveDraft`/`createDraft` sono riusciti (usata da tutte le azioni che salvano
la bozza). Il revisore ha un riquadro "Categorie e tag" con `updateTerms`;
agli altri è in sola lettura. `HIDDEN_CATEGORY_SLUGS` (`src/lib/terms/index.ts`)
nasconde `uncategorized`, `bez-rubriki`, `generated-texts`.

## Articolo del giorno

`writeArticle` (`src/lib/daily/run.ts`) riceve nel prompt l'elenco delle
categorie e i 150 tag più usati (`termsPrompt`) e restituisce `categorie` e
`tag` nello stesso JSON. `resolveAiTerms` scarta categorie inventate (max 2),
riusa i nomi dei tag esistenti, max 6 tag nuovi o esistenti. Salvataggio con
`savePostTerms` come server; se fallisce l'articolo parte con un avviso.
Test: `tests/unit/terms.test.ts`, `tests/unit/daily-run.test.ts`.

## Dati a mano

Il 2026-12-19 i post 32517 e 32518 (articoli IA già pubblicati) hanno avuto
categorie (Esteri, Finestra sull'Europa / Attualità) e tag (Ucraina, Unione
Europea, Donald Trump, Sanzioni, G20, …) con SQL diretto.
