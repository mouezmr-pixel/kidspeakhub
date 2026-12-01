/**
 * Bootstrap or update the primary administrator account safely for production or local setups.
 *
 * Usage:
 *   ADMIN_EMAIL="admin@kidspeak.dz" ADMIN_PASSWORD="StrongPassword#2026" ADMIN_NAME="School Director" \
 *     bun run --cwd scripts create-admin
 *   # or pass CLI arguments:
 *   bun ./scripts/src/create-admin.ts --email=admin@kidspeak.dz --password="StrongPassword#2026" --name="School Director"
 */
import bcrypt from "bcryptjs";

const WEAK_PASSWORDS = new Set(["admin123", "password", "password123", "12345678", "1234567890", "changeme"]);

function readArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const hit = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

const email = (readArg("email") ?? process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
const password = readArg("password") ?? process.env.ADMIN_PASSWORD ?? "";
const name = (readArg("name") ?? process.env.ADMIN_NAME ?? "Primary Admin").trim();
const databaseUrl = process.env.DATABASE_URL?.trim();

if (!databaseUrl) {
  console.error("Error: DATABASE_URL environment variable is required.");
  process.exit(1);
}

if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("Error: A valid ADMIN_EMAIL (or --email=...) is required.");
  process.exit(1);
}

if (password.length < 10 || WEAK_PASSWORDS.has(password.toLowerCase())) {
  console.error(
    "Error: ADMIN_PASSWORD (or --password=...) must be at least 10 characters and not a weak default.",
  );
  process.exit(1);
}

const rawProvider = process.env.DATABASE_PROVIDER?.trim();
const provider =
  rawProvider ||
  (databaseUrl.startsWith("postgres://") || databaseUrl.startsWith("postgresql://")
    ? "postgresql"
    : "sqlite");

const passwordHash = await bcrypt.hash(password, 12);

if (provider === "postgresql") {
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const existing = await client.query<{ id: number }>(
      `SELECT id FROM users WHERE email = $1 LIMIT 1`,
      [email],
    );
    if (existing.rows.length > 0) {
      await client.query(
        `UPDATE users
         SET name = $1, password_hash = $2, role = 'admin', custom_role_id = NULL, status = 'active'
         WHERE id = $3`,
        [name, passwordHash, existing.rows[0].id],
      );
      console.log(`Updated primary admin account: ${email}`);
    } else {
      await client.query(
        `INSERT INTO users (name, email, password_hash, role, custom_role_id, status)
         VALUES ($1, $2, $3, 'admin', NULL, 'active')`,
        [name, email, passwordHash],
      );
      console.log(`Created primary admin account: ${email}`);
    }
  } finally {
    await client.end();
  }
} else if (provider === "sqlite") {
  const { createClient } = await import("@libsql/client");
  const client = createClient({ url: databaseUrl });
  try {
    const existing = await client.execute({
      sql: `SELECT id FROM users WHERE email = ? LIMIT 1`,
      args: [email],
    });
    if (existing.rows.length > 0) {
      await client.execute({
        sql: `UPDATE users
              SET name = ?, password_hash = ?, role = 'admin', custom_role_id = NULL, status = 'active'
              WHERE id = ?`,
        args: [name, passwordHash, existing.rows[0].id as number],
      });
      console.log(`Updated primary admin account: ${email}`);
    } else {
      await client.execute({
        sql: `INSERT INTO users (name, email, password_hash, role, custom_role_id, status)
              VALUES (?, ?, ?, 'admin', NULL, 'active')`,
        args: [name, email, passwordHash],
      });
      console.log(`Created primary admin account: ${email}`);
    }
  } finally {
    client.close();
  }
} else {
  console.error(`Error: Unsupported DATABASE_PROVIDER "${provider}".`);
  process.exit(1);
}
