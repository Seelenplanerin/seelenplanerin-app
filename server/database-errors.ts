/** Safe error classification: never log SQL, parameters, credentials or raw messages. */
const TRANSIENT_CONNECTION_CODES = new Set([
  "ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EPIPE", "ENOTFOUND", "EAI_AGAIN",
  "PROTOCOL_CONNECTION_LOST", "PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR", "PROTOCOL_ENQUEUE_AFTER_QUIT",
  "PROTOCOL_PACKETS_OUT_OF_ORDER", "ERR_CONNECTION_CLOSED",
]);
export type DatabaseErrorSummary = { code: string; errno?: number; sqlState?: string; retryableConnection: boolean };
export function databaseErrorSummary(error: unknown): DatabaseErrorSummary {
  let current: unknown = error;
  const visited = new Set<unknown>();
  let selected: DatabaseErrorSummary = { code: "DATABASE_OPERATION_FAILED", retryableConnection: false };
  for (let depth = 0; current && depth < 8 && !visited.has(current); depth++) {
    visited.add(current);
    if (typeof current !== "object") break;
    const e = current as { code?: unknown; errno?: unknown; sqlState?: unknown; cause?: unknown };
    if (typeof e.code === "string" && /^[A-Z][A-Z0-9_]{1,63}$/.test(e.code)) {
      selected = {
        code: e.code,
        ...(typeof e.errno === "number" && Number.isFinite(e.errno) ? { errno: e.errno } : {}),
        ...(typeof e.sqlState === "string" && /^[A-Z0-9]{5}$/.test(e.sqlState) ? { sqlState: e.sqlState } : {}),
        retryableConnection: TRANSIENT_CONNECTION_CODES.has(e.code),
      };
    }
    current = e.cause;
  }
  return selected;
}
export function isRetryableDatabaseConnectionError(error: unknown): boolean {
  return databaseErrorSummary(error).retryableConnection;
}
export function logSafeDatabaseFailure(scope: string, error: unknown): void {
  console.error(`[Database] ${scope}`, databaseErrorSummary(error));
}
export function requireMysqlDatabaseUrl(value: string | undefined): string {
  if (!value) throw new Error("Datenbankkonfiguration fehlt.");
  try {
    const u = new URL(value);
    if (u.protocol !== "mysql:" || !u.hostname || !u.username || !u.pathname || u.pathname === "/") throw new Error();
    // Never accept a URL parameter disabling certificate verification.
    const ssl = u.searchParams.get("ssl");
    if (ssl && JSON.parse(ssl)?.rejectUnauthorized === false) throw new Error();
    return value;
  } catch {
    throw new Error("Ungültige oder unsichere MySQL-Datenbankkonfiguration.");
  }
}

/** Only known read statements may be replayed after an ambiguous connection loss. */
export function canReplayDatabaseRead(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current = error;
  for (let depth = 0; current && depth < 8 && !seen.has(current); depth++) {
    seen.add(current);
    if (typeof current !== "object") return false;
    const e = current as { sql?: unknown; query?: unknown; cause?: unknown };
    const statement = typeof e.sql === "string" ? e.sql : typeof e.query === "string" ? e.query : null;
    if (statement) return /^\s*(SELECT|SHOW)\b/i.test(statement) && !/\bFOR\s+UPDATE\b|\bLOCK\s+IN\s+SHARE\s+MODE\b/i.test(statement);
    current = e.cause;
  }
  return false;
}
