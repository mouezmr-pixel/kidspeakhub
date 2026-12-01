import { describe, it, expect, vi, afterEach } from "vitest";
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
import { db } from "@workspace/db";
import { checkDatabaseReadiness } from "./health";

const HOST_HEADER = "127.0.0.1:3000";

describe("Health & Readiness endpoints", () => {
  const hasOwnExecute = Object.prototype.hasOwnProperty.call(db, "execute");
  const hasOwnRun = Object.prototype.hasOwnProperty.call(db, "run");
  const origExecute = (db as any).execute;
  const origRun = (db as any).run;

  afterEach(() => {
    if (hasOwnExecute) {
      (db as any).execute = origExecute;
    } else {
      delete (db as any).execute;
    }
    if (hasOwnRun) {
      (db as any).run = origRun;
    } else {
      delete (db as any).run;
    }
  });

  it("GET /api/health returns fast liveness response without sensitive fields", async () => {
    const res = await request(app).get("/api/health").set("Host", HOST_HEADER);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(typeof res.body.uptime).toBe("number");
    expect(res.body.uptime).toBeGreaterThanOrEqual(0);
    expect(Number.isNaN(Date.parse(res.body.timestamp))).toBe(false);
    expect(res.body.databaseUrl).toBeUndefined();
    expect(res.body.env).toBeUndefined();
    expect(res.body.secret).toBeUndefined();
  });

  it("GET /api/health/ready returns 200 and latencyMs when database responds to SELECT 1", async () => {
    const res = await request(app).get("/api/health/ready").set("Host", HOST_HEADER);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ready");
    expect(res.body.database).toBe("ok");
    expect(typeof res.body.latencyMs).toBe("number");
    expect(res.body.latencyMs).toBeGreaterThanOrEqual(0);
    expect(Number.isNaN(Date.parse(res.body.timestamp))).toBe(false);
  });

  it("GET /api/health/ready returns 503 without leaking connection string on database failure", async () => {
    const leakedCreds = "postgresql://admin:s3cr3tP4ss@db.internal:5432/kidspeak_prod";
    (db as any).execute = vi.fn().mockRejectedValue(new Error(`ECONNREFUSED ${leakedCreds}`));
    (db as any).run = vi.fn().mockRejectedValue(new Error(`ECONNREFUSED ${leakedCreds}`));

    const res = await request(app).get("/api/health/ready").set("Host", HOST_HEADER);
    expect(res.status).toBe(503);
    expect(res.body.status).toBe("unavailable");
    expect(res.body.database).toBe("unreachable");
    expect(typeof res.body.latencyMs).toBe("number");

    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain("s3cr3tP4ss");
    expect(serialized).not.toContain("db.internal");
    expect(serialized).not.toContain("postgresql://");
  });

  it("checkDatabaseReadiness fails cleanly with timeout when database hangs", async () => {
    (db as any).execute = vi.fn(() => new Promise(() => {}));
    (db as any).run = vi.fn(() => new Promise(() => {}));

    const result = await checkDatabaseReadiness(40);
    expect(result.ok).toBe(false);
    expect(result.latencyMs).toBeGreaterThanOrEqual(30);
  });
});
