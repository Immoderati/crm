import { SITE_NAME, paths } from "./site";

// Pagina 404 minima per le risposte che non passano da React (route handler
// dei vecchi link). Stessi testi di src/app/not-found.tsx.
export function notFoundHtml() {
  return `<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Pagina non trovata · ${SITE_NAME}</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; font-family: system-ui, sans-serif; background: #fbfbfc; color: #1d1f24; display: grid; place-items: center; min-height: 100dvh; padding: 24px; box-sizing: border-box; }
  @media (prefers-color-scheme: dark) { body { background: #141518; color: #ececf1; } }
  main { max-width: 32rem; text-align: center; }
  .logo { display: inline-flex; width: 48px; height: 48px; border-radius: 12px; background: #d4323a; color: #fff; font: 700 28px/48px Georgia, serif; justify-content: center; }
  h1 { font-size: 1.75rem; margin: 20px 0 8px; }
  p { color: #6b6f78; line-height: 1.5; }
  a.btn { display: inline-block; margin: 8px 6px 0; padding: 10px 18px; border-radius: 999px; background: #1d1f24; color: #fff; text-decoration: none; font-weight: 600; }
  a.alt { background: transparent; color: inherit; border: 1px solid #c9ccd3; }
  @media (prefers-color-scheme: dark) { a.btn { background: #ececf1; color: #141518; } a.alt { background: transparent; color: inherit; } }
</style>
</head>
<body>
<main>
  <span class="logo" aria-hidden="true">I</span>
  <h1>Pagina non trovata</h1>
  <p>Il link potrebbe essere vecchio o sbagliato. Prova a cercare l'articolo o torna alla pagina iniziale.</p>
  <a class="btn" href="${paths.home()}">Vai agli ultimi articoli</a>
  <a class="btn alt" href="${paths.search()}">Cerca</a>
</main>
</body>
</html>
`;
}
