import { Router, type IRouter, type Request, type Response } from "express";
import { eq, inArray, and, ne, isNull, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db, roundMoney, usersTable, studentsTable, customRolesTable, sessionsTable } from "@workspace/db";
import { CreateUserBody, UpdateUserBody, GetUserParams, ListUsersQueryParams } from "@workspace/api-zod";
import { requireAuth, requireAccess } from "../middlewares/auth";
import { resolveBranchIdForWrite } from "../lib/ownership";

const router: IRouter = Router();

// Fields to select from usersTable (no password hash)
const userCols = {
  id: usersTable.id,
  name: usersTable.name,
  email: usersTable.email,
  role: usersTable.role,
  phone: usersTable.phone,
  phone2: usersTable.phone2,
  profilePicture: usersTable.profilePicture,
  bio: usersTable.bio,
  specialization: usersTable.specialization,
  emergencyContact1Name: usersTable.emergencyContact1Name,
  emergencyContact1Relation: usersTable.emergencyContact1Relation,
  emergencyContact1Phone: usersTable.emergencyContact1Phone,
  emergencyContact2Name: usersTable.emergencyContact2Name,
  emergencyContact2Relation: usersTable.emergencyContact2Relation,
  emergencyContact2Phone: usersTable.emergencyContact2Phone,
  ccpNumber: usersTable.ccpNumber,
  ccpKey: usersTable.ccpKey,
  rip: usersTable.rip,
  status: usersTable.status,
  paymentType: usersTable.paymentType,
  payPerSession: usersTable.payPerSession,
  monthlySalary: usersTable.monthlySalary,
  customRoleId: usersTable.customRoleId,
  branchId: usersTable.branchId,
  createdAt: usersTable.createdAt,
} as const;

function serialize(u: any, cr?: any) {
  return {
    ...u,
    createdAt: u.createdAt instanceof Date ? u.createdAt.toISOString() : u.createdAt,
    customRoleName: cr?.name ?? null,
    customRoleNameAr: cr?.nameAr ?? null,
    customRoleBaseTemplate: cr?.baseTemplate ?? null,
  };
}

const requireUsersAccess = requireAccess({ roles: ["admin", "branch_manager"], permission: "users" });

function isRealAdminUser(user: any): boolean {
  return user?.role === "admin" && !user?.customRoleId;
}

async function countOtherActiveAdmins(excludeUserId: number): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`CAST(count(*) AS INTEGER)` })
    .from(usersTable)
    .where(
      and(
        eq(usersTable.role, "admin"),
        eq(usersTable.status, "active"),
        isNull(usersTable.customRoleId),
        ne(usersTable.id, excludeUserId)
      )
    );
  return row?.count ?? 0;
}

router.get("/users", requireAuth, requireUsersAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as any).user;
  const params = ListUsersQueryParams.safeParse(req.query);

  const rows = await db
    .select({ user: userCols, customRole: customRolesTable })
    .from(usersTable)
    .leftJoin(customRolesTable, eq(usersTable.customRoleId, customRolesTable.id))
    .where(
      params.success && params.data.role
        ? eq(usersTable.role, params.data.role)
        : undefined
    );

  let serialized = rows.map(({ user, customRole }) => serialize(user, customRole));

  // Branch filter — all non-primary-admin users fail closed when unassigned and are strictly scoped
  if (!isRealAdminUser(user)) {
    if (!user.branchId) {
      res.json([]);
      return;
    }
    serialized = serialized.filter(u => (u as any).branchId === user.branchId);
  } else {
    const branchIdParam = (req.query as any).branchId;
    if (branchIdParam) {
      const bid = parseInt(branchIdParam);
      if (!isNaN(bid)) serialized = serialized.filter(u => (u as any).branchId === bid);
    }
  }

  res.json(serialized);
});

router.post("/users", requireAuth, requireUsersAccess, async (req: Request, res: Response): Promise<void> => {
  const actingUser = (req as any).user;
  const parsed = CreateUserBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { password, studentIds, ...rest } = parsed.data;
  if (!password || password.length < 8) {
    res.status(400).json({ error: "Password must be at least 8 characters" });
    return;
  }
  const passwordHash = await bcrypt.hash(password, 10);

  const body = req.body as any;
  const customRoleId = rest.customRoleId ?? (body.customRoleId ? parseInt(body.customRoleId) : null);

  // If customRoleId is provided, resolve baseTemplate as the role
  let effectiveRole = rest.role;
  let resolvedCustomRole: any = null;
  if (customRoleId) {
    const [cr] = await db.select().from(customRolesTable).where(eq(customRolesTable.id, customRoleId));
    if (!cr) { res.status(400).json({ error: "Custom role not found" }); return; }
    effectiveRole = cr.baseTemplate as any;
    resolvedCustomRole = cr;
  }

  const isRealAdmin = isRealAdminUser(actingUser);

  if (!isRealAdmin) {
    if (!actingUser.branchId) {
      res.status(403).json({ error: "Branch assignment required" });
      return;
    }
    if (["admin", "branch_manager"].includes(effectiveRole as string)) {
      res.status(403).json({ error: "Only a primary admin can create admin or branch manager accounts" });
      return;
    }
    if (customRoleId !== null) {
      res.status(403).json({ error: "Only a primary admin can assign custom roles or permissions" });
      return;
    }
  }

  const branchId = !isRealAdmin
    ? actingUser.branchId!
    : (rest.branchId !== undefined
      ? rest.branchId
      : (body.branchId !== undefined
        ? (body.branchId ? parseInt(body.branchId) : null)
        : await resolveBranchIdForWrite(actingUser, null)));

  const payPerSessionVal = rest.payPerSession ?? (body.payPerSession != null && body.payPerSession !== "" ? Number(body.payPerSession) : null);
  const monthlySalaryVal = rest.monthlySalary ?? (body.monthlySalary != null && body.monthlySalary !== "" ? Number(body.monthlySalary) : null);
  if (payPerSessionVal != null && (!Number.isFinite(payPerSessionVal) || payPerSessionVal < 0)) {
    res.status(400).json({ error: "payPerSession cannot be negative" });
    return;
  }
  if (monthlySalaryVal != null && (!Number.isFinite(monthlySalaryVal) || monthlySalaryVal < 0)) {
    res.status(400).json({ error: "monthlySalary cannot be negative" });
    return;
  }

  const [user] = await db.insert(usersTable).values({
    name: rest.name,
    email: rest.email,
    phone: rest.phone ?? null,
    phone2: rest.phone2 ?? null,
    profilePicture: rest.profilePicture ?? null,
    bio: rest.bio ?? null,
    specialization: rest.specialization ?? null,
    paymentType: rest.paymentType ?? null,
    payPerSession: payPerSessionVal != null ? roundMoney(payPerSessionVal) : null,
    monthlySalary: monthlySalaryVal != null ? roundMoney(monthlySalaryVal) : null,
    ccpNumber: rest.ccpNumber ?? null,
    ccpKey: rest.ccpKey ?? null,
    rip: rest.rip ?? null,
    status: rest.status ?? "active",
    role: effectiveRole,
    passwordHash,
    customRoleId: customRoleId ?? undefined,
    ...(branchId !== undefined ? { branchId } : {}),
  }).returning(userCols);

  if (!user) { res.status(500).json({ error: "Failed to create user" }); return; }

  if (effectiveRole === "parent" && studentIds && studentIds.length > 0) {
    await db.update(studentsTable).set({ parentId: user.id }).where(inArray(studentsTable.id, studentIds));
  }

  res.status(201).json(serialize(user, resolvedCustomRole));
});

router.get("/users/:id", requireAuth, requireUsersAccess, async (req: Request, res: Response): Promise<void> => {
  const actingUser = (req as any).user;
  const params = GetUserParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }

  const [row] = await db
    .select({ user: userCols, customRole: customRolesTable })
    .from(usersTable)
    .leftJoin(customRolesTable, eq(usersTable.customRoleId, customRolesTable.id))
    .where(eq(usersTable.id, params.data.id));

  if (!row) { res.status(404).json({ error: "User not found" }); return; }

  if (!isRealAdminUser(actingUser) && (!actingUser.branchId || row.user.branchId !== actingUser.branchId)) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  res.json(serialize(row.user, row.customRole));
});

router.put("/users/:id", requireAuth, requireUsersAccess, async (req: Request, res: Response): Promise<void> => {
  const actingUser = (req as any).user;
  const params = GetUserParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }

  const parsed = UpdateUserBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }

  const [existingTarget] = await db.select().from(usersTable).where(eq(usersTable.id, params.data.id));
  if (!existingTarget) { res.status(404).json({ error: "User not found" }); return; }

  const { password, studentIds, ...rest } = parsed.data;
  const body = req.body as any;

  // Prevent any user from changing their own role, customRoleId, permissions, or deactivating themselves
  if (params.data.id === actingUser.id) {
    if (body.permissions !== undefined) {
      res.status(403).json({ error: "You cannot change your own permissions" });
      return;
    }
    if (rest.role !== undefined && rest.role !== existingTarget.role) {
      res.status(403).json({ error: "You cannot change your own role" });
      return;
    }
    if (body.customRoleId !== undefined) {
      const nextCrId = body.customRoleId ? parseInt(body.customRoleId) : null;
      if (nextCrId !== (existingTarget.customRoleId ?? null)) {
        res.status(403).json({ error: "You cannot change your own custom role or permissions" });
        return;
      }
    }
    if (rest.status === "inactive") {
      res.status(403).json({ error: "You cannot deactivate your own account" });
      return;
    }
  }

  // Non-primary-admin (branch_manager or custom-role user) restrictions
  const isRealAdmin = isRealAdminUser(actingUser);
  if (!isRealAdmin) {
    if (existingTarget.role === "admin" || !actingUser.branchId || existingTarget.branchId !== actingUser.branchId) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    if (rest.role && ["admin", "branch_manager"].includes(rest.role as string) && rest.role !== existingTarget.role) {
      res.status(403).json({ error: "Only a primary admin can assign admin or branch manager roles" });
      return;
    }
    if (body.customRoleId !== undefined) {
      const nextCrId = body.customRoleId ? parseInt(body.customRoleId) : null;
      if (nextCrId !== (existingTarget.customRoleId ?? null)) {
        res.status(403).json({ error: "Only a primary admin can assign or change custom roles or permissions" });
        return;
      }
    }
    if (body.branchId !== undefined) {
      const targetBranch = body.branchId ? parseInt(body.branchId) : null;
      if (targetBranch !== actingUser.branchId) {
        res.status(403).json({ error: "You cannot reassign users to another branch" });
        return;
      }
    }
  }

  // Block deactivating or demoting the last active primary admin
  const targetIsActivePrimaryAdmin =
    existingTarget.role === "admin" &&
    existingTarget.status === "active" &&
    !existingTarget.customRoleId;
  if (targetIsActivePrimaryAdmin) {
    const nextStatus = rest.status ?? existingTarget.status;
    const nextRole = rest.role ?? existingTarget.role;
    const nextCrId = body.customRoleId !== undefined
      ? (body.customRoleId ? parseInt(body.customRoleId) : null)
      : existingTarget.customRoleId;
    if (nextStatus === "inactive" || nextRole !== "admin" || nextCrId !== null) {
      const others = await countOtherActiveAdmins(existingTarget.id);
      if (others === 0) {
        res.status(409).json({ error: "Cannot deactivate or demote the last active admin" });
        return;
      }
    }
  }

  if (password !== undefined && password !== "" && password.length < 8) {
    res.status(400).json({ error: "Password must be at least 8 characters" });
    return;
  }

  const updateData: Record<string, unknown> = { ...rest };
  if (password) updateData.passwordHash = await bcrypt.hash(password, 10);

  if (body.bio !== undefined) updateData.bio = body.bio || null;
  if (body.specialization !== undefined) updateData.specialization = body.specialization || null;
  if (body.paymentType !== undefined) updateData.paymentType = body.paymentType || null;
  if (body.payPerSession !== undefined) {
    const val = body.payPerSession != null && body.payPerSession !== "" ? Number(body.payPerSession) : null;
    if (val !== null && (!Number.isFinite(val) || val < 0)) {
      res.status(400).json({ error: "payPerSession cannot be negative" });
      return;
    }
    updateData.payPerSession = val !== null ? roundMoney(val) : null;
  }
  if (body.monthlySalary !== undefined) {
    const val = body.monthlySalary != null && body.monthlySalary !== "" ? Number(body.monthlySalary) : null;
    if (val !== null && (!Number.isFinite(val) || val < 0)) {
      res.status(400).json({ error: "monthlySalary cannot be negative" });
      return;
    }
    updateData.monthlySalary = val !== null ? roundMoney(val) : null;
  }
  if (body.ccpNumber !== undefined) updateData.ccpNumber = body.ccpNumber || null;
  if (body.ccpKey !== undefined) updateData.ccpKey = body.ccpKey || null;
  if (body.rip !== undefined) updateData.rip = body.rip || null;
  if (body.branchId !== undefined && isRealAdmin) {
    updateData.branchId = body.branchId ? parseInt(body.branchId) : null;
  }

  // Handle customRoleId
  let resolvedCustomRole: any = null;
  if (body.customRoleId !== undefined) {
    const crId = body.customRoleId ? parseInt(body.customRoleId) : null;
    updateData.customRoleId = crId;
    if (crId) {
      const [cr] = await db.select().from(customRolesTable).where(eq(customRolesTable.id, crId));
      if (!cr) { res.status(400).json({ error: "Custom role not found" }); return; }
      updateData.role = cr.baseTemplate;
      resolvedCustomRole = cr;
    }
  }

  const [user] = await db.update(usersTable).set(updateData).where(eq(usersTable.id, params.data.id)).returning(userCols);
  if (!user) { res.status(404).json({ error: "User not found" }); return; }

  // Revoke active sessions on deactivation, password change, or role/permission change
  const roleChanged = updateData.role !== undefined && updateData.role !== existingTarget.role;
  const customRoleChanged = updateData.customRoleId !== undefined && updateData.customRoleId !== existingTarget.customRoleId;
  if (password || user.status === "inactive" || roleChanged || customRoleChanged) {
    await db.delete(sessionsTable).where(eq(sessionsTable.userId, params.data.id));
  }

  if (rest.role === "parent" && studentIds !== undefined) {
    await db.update(studentsTable).set({ parentId: null }).where(eq(studentsTable.parentId, params.data.id));
    if (studentIds.length > 0) {
      await db.update(studentsTable).set({ parentId: params.data.id }).where(inArray(studentsTable.id, studentIds));
    }
  }

  // If no resolved custom role yet, fetch it
  if (!resolvedCustomRole && user.customRoleId) {
    const [cr] = await db.select().from(customRolesTable).where(eq(customRolesTable.id, user.customRoleId));
    resolvedCustomRole = cr ?? null;
  }

  res.json(serialize(user, resolvedCustomRole));
});

router.delete("/users/:id", requireAuth, requireUsersAccess, async (req: Request, res: Response): Promise<void> => {
  const actingUser = (req as any).user;
  const params = GetUserParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }

  if (params.data.id === actingUser.id) {
    res.status(403).json({ error: "You cannot delete your own account" });
    return;
  }

  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, params.data.id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }

  if (!isRealAdminUser(actingUser)) {
    if (target.role === "admin" || !actingUser.branchId || target.branchId !== actingUser.branchId) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
  }

  if (target.role === "admin" && target.status === "active" && !target.customRoleId) {
    const others = await countOtherActiveAdmins(target.id);
    if (others === 0) {
      res.status(409).json({ error: "Cannot delete the last active admin" });
      return;
    }
  }

  await db.delete(sessionsTable).where(eq(sessionsTable.userId, params.data.id));
  await db.delete(usersTable).where(eq(usersTable.id, params.data.id));

  res.json({ message: "User deleted successfully" });
});

export default router;
