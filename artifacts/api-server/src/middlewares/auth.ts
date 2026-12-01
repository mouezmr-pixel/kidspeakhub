import { type Request, type Response, type NextFunction } from "express";
import { eq, and, gt } from "drizzle-orm";
import { db, sessionsTable, usersTable, customRolesTable } from "@workspace/db";

// Extend user type to include resolved permissions
export type AuthUser = typeof usersTable.$inferSelect & {
  permissions: string[]; // empty for base-role users; populated for custom-role users
};

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = req.cookies?.["session_token"];
  if (!token) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const now = new Date();
  const [session] = await db
    .select({ user: usersTable })
    .from(sessionsTable)
    .innerJoin(usersTable, eq(sessionsTable.userId, usersTable.id))
    .where(and(eq(sessionsTable.token, token), gt(sessionsTable.expiresAt, now)));

  if (!session) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  if (session.user.status === "inactive") {
    res.status(403).json({ error: "Your account is inactive. Please contact the administration." });
    return;
  }

  let permissions: string[] = [];
  if (session.user.customRoleId) {
    const [cr] = await db
      .select({ permissions: customRolesTable.permissions })
      .from(customRolesTable)
      .where(eq(customRolesTable.id, session.user.customRoleId));
    permissions = cr?.permissions ?? [];
  }

  let effectiveBranchId = session.user.branchId;
  const isPrimaryAdmin = session.user.role === "admin" && !session.user.customRoleId;
  if (effectiveBranchId == null && !isPrimaryAdmin && session.user.role !== "parent") {
    const rawDefaultBranch = process.env.DEFAULT_BRANCH_ID?.trim();
    if (rawDefaultBranch) {
      const parsedDefault = Number.parseInt(rawDefaultBranch, 10);
      if (Number.isInteger(parsedDefault) && parsedDefault > 0) {
        effectiveBranchId = parsedDefault;
      }
    }
  }

  (req as Request & { user?: AuthUser }).user = {
    ...session.user,
    branchId: effectiveBranchId,
    permissions,
  };
  next();
}

export function requireRole(roles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = (req as Request & { user?: AuthUser }).user;
    if (!user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    if (!roles.includes(user.role)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    next();
  };
}

/**
 * Middleware for custom-role users: verifies the user's custom role includes
 * a specific permission key. Falls through for base-role users (they use requireRole).
 */
export function requirePermission(key: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = (req as Request & { user?: AuthUser }).user;
    if (!user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    // Base-role users (no customRoleId) bypass permission check — use requireRole for them
    if (!user.customRoleId) {
      next();
      return;
    }
    if (!user.permissions.includes(key)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    next();
  };
}

/**
 * Unified authorization middleware:
 * - For custom-role users (user.customRoleId set): strictly enforces `permission`
 *   on user.permissions (does NOT inherit baseTemplate role access). If no
 *   permission key is provided, falls back to `roles`.
 * - For base-role users: enforces `roles` when provided.
 */
export function requireAccess(options: { roles?: string[]; permission?: string | string[] }) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = (req as Request & { user?: AuthUser }).user;
    if (!user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    if (user.customRoleId) {
      if (options.permission) {
        const required = Array.isArray(options.permission) ? options.permission : [options.permission];
        if (!required.some((p) => user.permissions.includes(p))) {
          res.status(403).json({ error: "Forbidden" });
          return;
        }
        next();
        return;
      }
      if (options.roles && options.roles.includes(user.role)) {
        next();
        return;
      }
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    if (options.roles && !options.roles.includes(user.role)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    next();
  };
}
