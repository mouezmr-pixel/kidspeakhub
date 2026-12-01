import path from "node:path";
import fs from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import type { Server } from "node:http";
import express from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import app from "./app";
import { logger } from "./lib/logger";
import { validateProductionEnv } from "./lib/env";

const rawPort = process.env["PORT"] ?? "3000";
const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const kidspeakDir = path.resolve(import.meta.dirname, "../../kidspeak");
const distPublicCandidates = [
  path.resolve(kidspeakDir, "dist/public"),
  path.resolve(process.cwd(), "artifacts/kidspeak/dist/public"),
];
const distPublicDir =
  distPublicCandidates.find((dir) => fs.existsSync(dir)) ?? distPublicCandidates[0];

async function closeDatabaseClient(): Promise<void> {
  const client = (db as unknown as {
    $client?: { end?: () => Promise<void>; close?: () => void };
  })?.$client;
  if (!client) return;
  try {
    if (typeof client.end === "function") {
      await client.end();
    } else if (typeof client.close === "function") {
      client.close();
    }
  } catch (err) {
    logger.warn({ err }, "Error closing database client during shutdown");
  }
}

function setupGracefulShutdown(server: Server): void {
  let shuttingDown = false;
  const SHUTDOWN_TIMEOUT_MS = 10_000;

  const shutdown = (signal: NodeJS.Signals) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "Received shutdown signal, draining in-flight requests...");

    const forceTimer = setTimeout(() => {
      logger.error("Graceful shutdown timed out — forcing process exit");
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceTimer.unref();

    server.close(async (err) => {
      clearTimeout(forceTimer);
      await closeDatabaseClient();
      if (err) {
        logger.error({ err }, "Error while closing HTTP server");
        process.exit(1);
      }
      logger.info("Server shut down cleanly");
      process.exit(0);
    });

    server.closeIdleConnections?.();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

async function startServer() {
  validateProductionEnv();

  if (process.env.DATABASE_URL?.trim()) {
    const pingDb = db as unknown as {
      execute?: (query: ReturnType<typeof sql>) => Promise<unknown>;
      run?: (query: ReturnType<typeof sql>) => Promise<unknown>;
    };
    if (typeof pingDb.execute === "function") {
      await pingDb.execute(sql`SELECT 1`);
    } else if (typeof pingDb.run === "function") {
      await pingDb.run(sql`SELECT 1`);
    }
  }

  app.get("/healthz", (_req, res) => {
    res.json({ status: "ok" });
  });

  if (process.env.NODE_ENV !== "production" && fs.existsSync(kidspeakDir)) {
    const kidspeakRequire = createRequire(path.join(kidspeakDir, "package.json"));
    const vitePath = kidspeakRequire.resolve("vite");
    const { createServer: createViteServer } = await import(pathToFileURL(vitePath).href);
    const vite = await createViteServer({
      configFile: path.resolve(kidspeakDir, "vite.config.ts"),
      optimizeDeps: {
        entries: [path.resolve(kidspeakDir, "index.html")],
      },
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: "spa",
    });
    // HMR & WebSocket are disabled in AI Studio preview; serve a no-WS shim for
    // /@vite/client so Vite 7 does not attempt a WebSocket handshake on port 24678.
    app.get("/@vite/client", (_req, res) => {
      res.type("application/javascript").send(`
import "/@vite/env";
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== "undefined") {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
      if (el.getAttribute("data-vite-dev-id") === id) el.remove();
    });
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay {
  constructor() {}
  close() {}
}
`);
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPublicDir)) {
    app.use(express.static(distPublicDir));
    app.use("/api", (_req, res) => {
      res.status(404).json({ error: "Not found" });
    });
    app.use((_req, res) => {
      res.sendFile(path.join(distPublicDir, "index.html"));
    });
  } else {
    logger.warn({ distPublicDir }, "Built frontend directory not found");
  }

  const server = app.listen(port, "0.0.0.0", (err) => {
    if (err) {
      logger.error({ err }, "Error listening on port");
      process.exit(1);
    }

    logger.info({ port }, "Server listening on 0.0.0.0");
  });

  setupGracefulShutdown(server);
}

startServer().catch((err) => {
  logger.error({ err }, "Failed to start server");
  process.exit(1);
});
