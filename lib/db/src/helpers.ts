import { sql } from "drizzle-orm";
import type { SQL, SQLWrapper } from "drizzle-orm";

/**
 * Resolves the active database provider from DATABASE_PROVIDER or DATABASE_URL.
 */
export function resolveDbProvider(
  rawProvider = process.env.DATABASE_PROVIDER?.trim(),
  url = process.env.DATABASE_URL?.trim(),
): "sqlite" | "postgresql" {
  const isUnitTest =
    process.env.VITEST === "true" ||
    process.env.NODE_ENV === "test";

  const resolved =
    rawProvider ||
    (!isUnitTest &&
    (url?.startsWith("postgres://") || url?.startsWith("postgresql://"))
      ? "postgresql"
      : "sqlite");

  if (resolved !== "sqlite" && resolved !== "postgresql") {
    throw new Error(
      `Invalid DATABASE_PROVIDER "${rawProvider}". Accepted values: "sqlite" | "postgresql".`,
    );
  }
  return resolved;
}

/**
 * The active database provider, read once at module load.
 */
export const dbProvider = resolveDbProvider();

/**
 * Converts a number or numeric string (such as PostgreSQL numeric/decimal text)
 * into a finite JS number, returning fallback if conversion fails.
 */
export function toFiniteNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : fallback;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

/**
 * Rounds a monetary value to 2 decimal places safely without floating-point drift.
 */
export function roundMoney(value: unknown): number {
  const n = toFiniteNumber(value, 0);
  if (n === 0) return 0;
  const sign = n < 0 ? -1 : 1;
  const rounded = (sign * Math.round((Math.abs(n) + Number.EPSILON) * 100)) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Internal helper — accepts provider explicitly so it can be unit-tested
 * without environment manipulation.
 */
export function _monthOfForProvider(
  column: SQLWrapper,
  provider: "sqlite" | "postgresql",
): SQL<string> {
  if (provider === "postgresql") {
    return sql<string>`to_char(${column}, 'YYYY-MM')`;
  }
  return sql<string>`CASE WHEN typeof(${column}) IN ('integer', 'real') THEN strftime('%Y-%m', ${column} / 1000.0, 'unixepoch') ELSE strftime('%Y-%m', ${column}) END`;
}

/**
 * Returns a SQL expression that formats a timestamp column as 'YYYY-MM'.
 *
 * - SQLite:     strftime('%Y-%m', column)
 * - PostgreSQL: to_char(column, 'YYYY-MM')
 *
 * Use in .select(), .groupBy(), and .orderBy().
 */
export function monthOf(column: SQLWrapper): SQL<string> {
  return _monthOfForProvider(column, dbProvider);
}
