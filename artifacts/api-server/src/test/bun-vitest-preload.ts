if (!process.env.DATABASE_PROVIDER) {
  process.env.DATABASE_PROVIDER = "sqlite";
}

import { vi, mock } from "bun:test";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";

const originalModule = mock.module.bind(mock);

// Pre-import @workspace/db outside mock.module() and build a synchronous in-memory DB mock
const dbEntry = Bun.resolveSync("@workspace/db", path.resolve(import.meta.dir, "../.."));
const preloadedDb = await import(pathToFileURL(dbEntry).href + "?__original=1");

// Use shared-cache in-memory URI so @libsql/client reconnects after transaction() keep tables intact
const client = createClient({ url: "file::memory:?cache=shared" });

let fkDesired = false;
let fkDirtyAfterTx = false;
const origExecute = client.execute.bind(client);
const origTransaction = client.transaction.bind(client);

client.execute = (async (stmtOrSql: any, args?: any) => {
  const sqlStr = typeof stmtOrSql === "string" ? stmtOrSql : stmtOrSql?.sql ?? "";
  if (/PRAGMA\s+foreign_keys\s*=\s*ON/i.test(sqlStr)) {
    fkDesired = true;
    fkDirtyAfterTx = false;
  } else if (/PRAGMA\s+foreign_keys\s*=\s*OFF/i.test(sqlStr)) {
    fkDesired = false;
    fkDirtyAfterTx = false;
  } else if (fkDesired && fkDirtyAfterTx) {
    fkDirtyAfterTx = false;
    await origExecute("PRAGMA foreign_keys = ON");
  }
  return origExecute(stmtOrSql, args);
}) as typeof client.execute;

client.transaction = (async (mode?: any) => {
  const tx = await origTransaction(mode);
  fkDirtyAfterTx = true;
  if (fkDesired) {
    await tx.execute("PRAGMA foreign_keys = ON");
  }
  return tx;
}) as typeof client.transaction;

const schemaOnly: Record<string, unknown> = {};
for (const [key, value] of Object.entries(preloadedDb)) {
  if (key !== "db" && key !== "default") {
    schemaOnly[key] = value;
  }
}
const db = drizzle(client, { schema: schemaOnly });

(globalThis as any).__bunTestDb = { client, db };

originalModule("@workspace/db", () => ({
  ...preloadedDb,
  db,
}));

(vi as any).hoisted = <T>(fn: () => T): T => fn();

(vi as any).mock = (specifier: string, factory?: (...args: any[]) => any) => {
  if (specifier === "@workspace/db") return;
  if (!factory) return;
  return originalModule(specifier, factory);
};
