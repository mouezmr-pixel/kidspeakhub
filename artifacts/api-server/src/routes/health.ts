import { Router, type IRouter } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { HealthCheckResponse } from "@workspace/api-zod";
import { logger } from "../lib/logger";

const router: IRouter = Router();
const DEFAULT_READINESS_TIMEOUT_MS = 2_000;

export interface ReadinessCheckResult {
  ok: boolean;
  latencyMs: number;
}

async function executeDbPing(): Promise<void> {
  const pingDb = db as unknown as {
    execute?: (query: ReturnType<typeof sql>) => Promise<unknown>;
    run?: (query: ReturnType<typeof sql>) => Promise<unknown>;
  };

  if (typeof pingDb.execute === "function") {
    await pingDb.execute(sql`SELECT 1`);
    return;
  }
  if (typeof pingDb.run === "function") {
    await pingDb.run(sql`SELECT 1`);
    return;
  }
  throw new Error("Database client does not expose execute or run");
}

export async function checkDatabaseReadiness(
  timeoutMs = DEFAULT_READINESS_TIMEOUT_MS,
): Promise<ReadinessCheckResult> {
  const started = performance.now();
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    await Promise.race([
      executeDbPing(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Database readiness check timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);

    return {
      ok: true,
      latencyMs: Number((performance.now() - started).toFixed(2)),
    };
  } catch (err) {
    logger.error({ err }, "Database readiness check failed");
    return {
      ok: false,
      latencyMs: Number((performance.now() - started).toFixed(2)),
    };
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

router.get("/healthz", (_req, res) => {
  const data = HealthCheckResponse.parse({ status: "ok" });
  res.json(data);
});

router.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

router.get("/health/ready", async (_req, res) => {
  const result = await checkDatabaseReadiness();
  if (!result.ok) {
    res.status(503).json({
      status: "unavailable",
      database: "unreachable",
      latencyMs: result.latencyMs,
      timestamp: new Date().toISOString(),
    });
    return;
  }

  res.status(200).json({
    status: "ready",
    database: "ok",
    latencyMs: result.latencyMs,
    timestamp: new Date().toISOString(),
  });
});

export default router;
