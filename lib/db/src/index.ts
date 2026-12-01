import type { LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";

function makeChainable(result: unknown = []): unknown {
  const promise = Promise.resolve(result);
  const fn = () => makeChainable(result);
  return new Proxy(fn, {
    get(_target, prop) {
      if (prop === "then") return promise.then.bind(promise);
      if (prop === "catch") return promise.catch.bind(promise);
      if (prop === "finally") return promise.finally.bind(promise);
      if (prop === Symbol.toStringTag) return "Promise";
      return () => makeChainable(result);
    },
  });
}

function createMockDb(): LibSQLDatabase<typeof schema> {
  const queryTableProxy = new Proxy(
    {},
    {
      get(_t, method) {
        if (method === "findFirst") return () => makeChainable(null);
        return () => makeChainable([]);
      },
    },
  );
  const queryProxy = new Proxy({}, { get: () => queryTableProxy });
  const mock: unknown = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === "query") return queryProxy;
        if (prop === "transaction") {
          return async (cb: (tx: LibSQLDatabase<typeof schema>) => Promise<unknown>) => cb(mock as LibSQLDatabase<typeof schema>);
        }
        if (prop === "execute") return async () => ({ rows: [] });
        return () => makeChainable([]);
      },
    },
  );
  return mock as LibSQLDatabase<typeof schema>;
}

const url = process.env.DATABASE_URL?.trim();
const rawProvider = process.env.DATABASE_PROVIDER?.trim();
const provider =
  rawProvider ||
  (url?.startsWith("postgres://") || url?.startsWith("postgresql://")
    ? "postgresql"
    : "sqlite");
const isProduction = process.env.NODE_ENV === "production";
const allowMockDb = process.env.ALLOW_MOCK_DB === "true";

let db!: LibSQLDatabase<typeof schema>;

if (!url) {
  if (isProduction && !allowMockDb) {
    throw new Error(
      "FATAL: DATABASE_URL must be configured in production (set ALLOW_MOCK_DB=true only for AI Studio preview, never for real use).",
    );
  }
  console.warn(
    isProduction
      ? "[AI Studio] DATABASE_URL not set — running with ALLOW_MOCK_DB=true in-memory mock DB (preview only, never for real use)"
      : "[AI Studio] DATABASE_URL not set — using in-memory mock DB (development only)",
  );
  db = createMockDb();
} else if (provider !== "sqlite" && provider !== "postgresql") {
  if (isProduction) {
    throw new Error(`FATAL: Invalid DATABASE_PROVIDER "${provider}" in production.`);
  }
  console.warn(`[AI Studio] Invalid DATABASE_PROVIDER "${provider}" — using in-memory mock DB (development only)`);
  db = createMockDb();
} else {
  try {
    if (provider === "postgresql") {
      const [{ drizzle }, { Pool }] = await Promise.all([
        import("drizzle-orm/node-postgres"),
        import("pg"),
      ]);
      db = drizzle(new Pool({ connectionString: url }), { schema }) as unknown as LibSQLDatabase<typeof schema>;
    } else {
      const [{ drizzle }, { createClient }] = await Promise.all([
        import("drizzle-orm/libsql"),
        import("@libsql/client"),
      ]);
      db = drizzle(createClient({ url }), { schema });
    }
  } catch (err) {
    if (isProduction) {
      throw new Error(
        `FATAL: Database initialization failed in production: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    console.warn("[AI Studio] Database connection failed — using in-memory mock DB (development only)", err);
    db = createMockDb();
  }
}

export { db };
export * from "./schema";
export * from "./helpers";
