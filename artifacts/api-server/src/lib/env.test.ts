import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import { createClient } from "@libsql/client";

const testState = vi.hoisted(() => ({
  client: ((globalThis as any).__bunTestDb?.client ?? null) as ReturnType<typeof createClient> | null,
  db: ((globalThis as any).__bunTestDb?.db ?? null) as any,
}));

vi.mock("@workspace/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/db")>();
  const { createClient: makeClient } = await import("@libsql/client");
  const { drizzle: makeDrizzle } = await import("drizzle-orm/libsql");

  const client = makeClient({ url: ":memory:" });
  const schemaOnly: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(actual)) {
    if (key !== "db" && key !== "default") {
      schemaOnly[key] = value;
    }
  }
  const db = makeDrizzle(client, { schema: schemaOnly });
  testState.client = client;
  testState.db = db;

  return {
    ...actual,
    db,
  };
});

import app from "../app";
import { validateProductionEnv, isWeakSessionSecret } from "./env";

describe("Production environment validation & security headers", () => {
  it("allows missing DATABASE_URL and SESSION_SECRET outside production", () => {
    expect(() => validateProductionEnv({ NODE_ENV: "development" })).not.toThrow();
    expect(() => validateProductionEnv({ NODE_ENV: "test" })).not.toThrow();
  });

  it("throws clear FATAL errors in production when DATABASE_URL or strong SESSION_SECRET is missing", () => {
    const strongSecret = "k9P#xQ2mV7!zL4nR8wT1yB6cF3hJ5dS0";

    expect(() =>
      validateProductionEnv({ NODE_ENV: "production", SESSION_SECRET: strongSecret }),
    ).toThrow(/DATABASE_URL/);

    expect(() =>
      validateProductionEnv({ NODE_ENV: "production", DATABASE_URL: "postgresql://u:p@host/db" }),
    ).toThrow(/SESSION_SECRET/);

    expect(() =>
      validateProductionEnv({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://u:p@host/db",
        SESSION_SECRET: "too-short",
      }),
    ).toThrow(/SESSION_SECRET/);

    expect(() =>
      validateProductionEnv({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://u:p@host/db",
        SESSION_SECRET: "default-secret-should-never-be-accepted-here",
      }),
    ).toThrow(/SESSION_SECRET/);

    expect(isWeakSessionSecret("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")).toBe(true);
    expect(isWeakSessionSecret(strongSecret)).toBe(false);

    expect(() =>
      validateProductionEnv({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://u:p@host/db",
        SESSION_SECRET: strongSecret,
      }),
    ).not.toThrow();
  });

  it("sets hardened security headers and removes X-Powered-By", async () => {
    const res = await request(app).get("/api/health").set("Host", "127.0.0.1:3000");
    expect(res.status).toBe(200);
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBe("DENY");
    expect(res.headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(res.headers["x-dns-prefetch-control"]).toBe("off");
  });
});
