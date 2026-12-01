import { logger } from "./logger";

const MIN_SESSION_SECRET_LENGTH = 32;

const WEAK_SECRET_PATTERNS = [
  "changeme",
  "change-me",
  "replace-me",
  "your-secret",
  "session_secret",
  "session-secret",
  "kidspeak-secret",
  "default-secret",
  "supersecret",
  "password",
  "example",
  "1234567890",
  "abcdefghij",
];

export function isWeakSessionSecret(secret: string): boolean {
  const normalized = secret.trim().toLowerCase();
  if (normalized.length < MIN_SESSION_SECRET_LENGTH) return true;
  if (WEAK_SECRET_PATTERNS.some((pattern) => normalized.includes(pattern))) return true;
  // Require reasonable entropy (at least 8 unique characters)
  if (new Set(normalized).size < 8) return true;
  return false;
}

/**
 * Validates critical runtime environment variables before starting the HTTP server
 * in production mode. No-op in development/test so local runs and test suites work cleanly.
 */
export function validateProductionEnv(
  env: Record<string, string | undefined> = process.env,
): void {
  if (env.NODE_ENV !== "production") return;

  const hasDatabaseUrl = Boolean(env.DATABASE_URL?.trim());
  const allowMockDb = env.ALLOW_MOCK_DB === "true";

  if (!hasDatabaseUrl) {
    if (!allowMockDb) {
      throw new Error(
        "FATAL: DATABASE_URL must be configured in production (set ALLOW_MOCK_DB=true only for throwaway preview).",
      );
    }
    logger.warn(
      "DATABASE_URL not configured — running with ALLOW_MOCK_DB=true fallback (preview only)",
    );
  }

  const sessionSecret = env.SESSION_SECRET?.trim() ?? "";
  if (!sessionSecret) {
    throw new Error(
      "FATAL: SESSION_SECRET must be configured in production (at least 32 random characters).",
    );
  }
  if (isWeakSessionSecret(sessionSecret)) {
    throw new Error(
      `FATAL: SESSION_SECRET is too weak or shorter than ${MIN_SESSION_SECRET_LENGTH} characters. Generate a strong random secret before starting production.`,
    );
  }
}
