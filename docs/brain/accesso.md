# Accesso, verifica in due passaggi (2FA) e durata delle sessioni

Chi gestisce cosa: **Supabase Auth** crea e firma i token (access token JWT di
1 ora, refresh token a uso singolo con rotazione, sessioni senza scadenza: il
piano Free non ha "time-box" né timeout per inattività). **L'app** tiene i token
nei cookie (`@supabase/ssr`), li rinnova nel proxy e fa rispettare 2FA e
scadenze. Le regole pure stanno in `src/lib/session-policy.ts` (test in
`tests/unit/session-policy.test.ts`).

## Flusso

1. `/login` (`signInWithPassword`) → sessione `aal1` → redirect a
   `/accesso/verifica?next=...`.
2. `/accesso/verifica` (`src/components/mfa-form.tsx`, client): se c'è un
   fattore TOTP verificato chiede il codice (`challengeAndVerify`, prova tutti i
   fattori verificati); se no toglie i fattori `unverified` rimasti e fa
   `mfa.enroll` TOTP. Mostra prima il pulsante "Aggiungi all'app dei codici"
   (link `otpauth://` = `totp.uri`, apre l'app sul telefono; su iPhone l'app "Password" di sistema, su Android serve un'app: link a Google Authenticator su Play Store e App Store), il QR e la chiave
   solo dentro un `<details>` per chi è al computer. Dopo la verifica il token è
   `aal2` e si va a `next` con un caricamento completo della pagina.
3. Il **proxy** (`src/lib/supabase/proxy.ts`), per ogni pagina privata e
   `/api/*`: senza utente → `/login`; sessione più vecchia di
   `MAX_SESSION_DAYS` (30, dal claim `amr`: timestamp più vecchio) →
   `/esci?motivo=scaduta`; token non `aal2` → `/accesso/verifica`. I redirect
   copiano i cookie appena rinnovati.
4. **Inattività admin** (`ADMIN_IDLE_DAYS` = 7): cookie httpOnly
   `imm_ultima_attivita` (ms), riscritto dal proxy al massimo ogni 5 minuti. Il
   proxy passa il valore *precedente* nell'header interno
   `x-imm-ultima-attivita` (quello del client viene cancellato);
   `getCurrentUser()` lo legge e, se il ruolo è admin e il valore è troppo
   vecchio, manda a `/esci?motivo=inattivita`. Cookie assente = nessun controllo.
5. `/esci` (route GET, pubblica nel proxy): `signOut({ scope: "local" })`,
   cancella il cookie di attività, `/login?message=...` (`SIGN_OUT_REASONS`).
6. Profilo: "Esci da tutti i dispositivi" = `signOut({ scope: "global" })`;
   gli altri dispositivi cadono al prossimo rinnovo (entro 1 ora).
7. Utenti (admin): stato 2FA di ognuno e "Azzera 2FA" = `auth.admin.mfa`
   `listFactors` + `deleteFactor` con la chiave segreta (`createAdminClient`).

## Nel database (la regola vera)

Migrazione `20261207100000_mfa_required.sql`:

- `private.mfa_ok()`: vero se la richiesta non è di un utente `authenticated`
  oppure se il claim `aal` è `aal2`. Anon e `service_role` non cambiano.
- `private.current_role()` e `private.current_author_id()` restituiscono null
  senza 2FA: tutte le funzioni che controllano il ruolo rifiutano.
  `update_my_profile` controlla `mfa_ok()` a parte.
- Policy **restrittiva** `"2FA richiesta"` su **ogni** tabella di `public`
  (per `authenticated`). Ogni tabella nuova deve averla:
  `tests/db/mfa.test.ts` fallisce se manca.
- Nei test `db.as(utente)` usa `aal2`; `db.as(utente, { aal: "aal1" })` simula
  chi ha solo la password.

## Da sapere

- Profilo, cambio email/password: la password attuale si controlla con un
  client a parte senza cookie (`checkPassword`), altrimenti la sessione del
  browser tornerebbe `aal1`.
- I link email di Supabase (`/auth/callback`) creano una sessione `aal1`: dopo
  si passa di nuovo dal codice.
- Codici di recupero MFA: in Supabase sono sperimentali e non disponibili ai
  progetti (dic 2026). Recupero = "Azzera 2FA" da un altro admin; per l'unico
  admin, cancellare il fattore dal pannello Supabase (Authentication → Users).
