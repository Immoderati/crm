// Indirizzo del Postgres di prova. Predefinito: quello avviato con
//   docker run -d --name immoderati-test-db -p 54329:5432 -e POSTGRES_PASSWORD=postgres postgres:17
// In GitHub Actions lo imposta il workflow (TEST_DATABASE_URL).
const DEFAULT = "postgres://postgres:postgres@localhost:54329/postgres";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "postgres"]);

// Rifiuta qualsiasi indirizzo che non sia locale: i test cancellano e
// ricreano il database, quindi non devono MAI toccare quello live.
export function adminUrl() {
  const raw = process.env.TEST_DATABASE_URL || DEFAULT;
  const url = new URL(raw);
  if (!LOCAL_HOSTS.has(url.hostname) || /supabase/i.test(raw)) {
    throw new Error(
      `TEST_DATABASE_URL punta a "${url.hostname}": i test del database girano solo su un Postgres locale usa e getta.`,
    );
  }
  return raw;
}

export function testUrl() {
  const url = new URL(adminUrl());
  url.pathname = "/immoderati_test";
  return url.toString();
}
