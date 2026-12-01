import { Router, type Request, type Response } from "express";
import { db, activityRequestsTable, activityConsentsTable, usersTable, groupStudentsTable, studentsTable, levelsTable, groupsTable } from "@workspace/db";
import { desc, eq, and, or, inArray } from "drizzle-orm";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { getAccessibleGroup, isPrimaryAdmin } from "../lib/ownership";

const router = Router();

// ── helpers ────────────────────────────────────────────────────────────────

async function getParentRelevantRequestIds(parentId: number): Promise<number[]> {
  const pupils = await db
    .select({
      id: studentsTable.id,
      levelId: studentsTable.levelId,
      teacherId: studentsTable.teacherId,
      branchId: studentsTable.branchId,
    })
    .from(studentsTable)
    .where(eq(studentsTable.parentId, parentId));

  // Parents with no children see no activity requests (fail closed, never "all")
  if (pupils.length === 0) return [];

  const pupilIds = pupils.map((p) => p.id);
  const levelIds = [...new Set(pupils.map((p) => p.levelId).filter(Boolean))] as number[];
  const teacherIds = [...new Set(pupils.map((p) => p.teacherId).filter(Boolean))] as number[];
  const branchIds = [...new Set(pupils.map((p) => p.branchId).filter((b): b is number => b != null))];

  const groupRows = await db
    .selectDistinct({ groupId: groupStudentsTable.groupId })
    .from(groupStudentsTable)
    .where(inArray(groupStudentsTable.studentId, pupilIds));
  const groupIds = groupRows.map((r) => r.groupId);

  const conditions = [eq(activityRequestsTable.targetType, "all")];

  if (levelIds.length > 0) {
    conditions.push(
      and(
        eq(activityRequestsTable.targetType, "level"),
        inArray(activityRequestsTable.targetId, levelIds),
      )!,
    );
  }
  if (groupIds.length > 0) {
    conditions.push(
      and(
        eq(activityRequestsTable.targetType, "group"),
        inArray(activityRequestsTable.targetId, groupIds),
      )!,
    );
  }
  if (teacherIds.length > 0) {
    conditions.push(
      and(
        eq(activityRequestsTable.targetType, "teacher"),
        inArray(activityRequestsTable.targetId, teacherIds),
      )!,
    );
  }

  const relevant = await db
    .select({
      id: activityRequestsTable.id,
      targetType: activityRequestsTable.targetType,
      authorId: activityRequestsTable.authorId,
      authorRole: usersTable.role,
      authorCustomRoleId: usersTable.customRoleId,
      authorBranchId: usersTable.branchId,
    })
    .from(activityRequestsTable)
    .leftJoin(usersTable, eq(activityRequestsTable.authorId, usersTable.id))
    .where(or(...conditions));

  return relevant
    .filter((r) => {
      if (r.targetType !== "all") return true;
      if (r.authorId == null) return true;
      if (r.authorRole === "admin" && r.authorCustomRoleId == null) return true;
      return r.authorBranchId != null && branchIds.includes(r.authorBranchId);
    })
    .map((r) => r.id);
}

async function isRequestAccessibleToStaff(
  user: AuthUser,
  request: { authorId: number | null; targetType: string; targetId: number | null },
): Promise<boolean> {
  if (isPrimaryAdmin(user)) return true;
  if (user.branchId == null) return false;

  if (request.authorId != null) {
    const [author] = await db
      .select({ role: usersTable.role, customRoleId: usersTable.customRoleId, branchId: usersTable.branchId })
      .from(usersTable)
      .where(eq(usersTable.id, request.authorId));
    if (author) {
      if (author.branchId === user.branchId) return true;
      if (author.role === "admin" && author.customRoleId == null && request.targetType === "all") {
        return true;
      }
      if (author.branchId != null && author.branchId !== user.branchId) return false;
    }
  }

  if (request.targetType === "group" && request.targetId != null) {
    const [group] = await db
      .select({ branchId: groupsTable.branchId })
      .from(groupsTable)
      .where(eq(groupsTable.id, request.targetId));
    return Boolean(group && group.branchId === user.branchId);
  }

  if (request.targetType === "teacher" && request.targetId != null) {
    const [teacher] = await db
      .select({ branchId: usersTable.branchId })
      .from(usersTable)
      .where(eq(usersTable.id, request.targetId));
    return Boolean(teacher && teacher.branchId === user.branchId);
  }

  return request.targetType === "all" && request.authorId == null;
}

async function resolveTargetLabel(targetType: string, targetId: number | null): Promise<string> {
  if (targetType === "all" || targetId === null) return "all";

  if (targetType === "level") {
    const [row] = await db
      .select({ name: levelsTable.name })
      .from(levelsTable)
      .where(eq(levelsTable.id, targetId));
    return row?.name ? `Level: ${row.name}` : `Level #${targetId}`;
  }
  if (targetType === "group") {
    const [row] = await db
      .select({ name: groupsTable.name })
      .from(groupsTable)
      .where(eq(groupsTable.id, targetId));
    return row?.name ? `Group: ${row.name}` : `Group #${targetId}`;
  }
  if (targetType === "teacher") {
    const [row] = await db
      .select({ name: usersTable.name })
      .from(usersTable)
      .where(eq(usersTable.id, targetId));
    return row?.name ? `Teacher: ${row.name}` : `Teacher #${targetId}`;
  }
  return "all";
}

// ── GET /api/requests/audience-options ─────────────────────────────────────

router.get(
  "/requests/audience-options",
  requireAuth,
  requireAccess({ roles: ["admin", "branch_manager"], permission: "requests" }),
  async (req: Request, res: Response) => {
    const user = (req as Request & { user: AuthUser }).user;

    try {
      if (!isPrimaryAdmin(user) && user.branchId == null) {
        res.json({ levels: [], groups: [], teachers: [] });
        return;
      }

      const [levels, groups, teachers] = await Promise.all([
        db.select({ id: levelsTable.id, name: levelsTable.name }).from(levelsTable).orderBy(levelsTable.name),
        isPrimaryAdmin(user)
          ? db.select({ id: groupsTable.id, name: groupsTable.name }).from(groupsTable).orderBy(groupsTable.name)
          : db
              .select({ id: groupsTable.id, name: groupsTable.name })
              .from(groupsTable)
              .where(eq(groupsTable.branchId, user.branchId!))
              .orderBy(groupsTable.name),
        isPrimaryAdmin(user)
          ? db
              .select({ id: usersTable.id, name: usersTable.name })
              .from(usersTable)
              .where(eq(usersTable.role, "teacher"))
              .orderBy(usersTable.name)
          : db
              .select({ id: usersTable.id, name: usersTable.name })
              .from(usersTable)
              .where(and(eq(usersTable.role, "teacher"), eq(usersTable.branchId, user.branchId!)))
              .orderBy(usersTable.name),
      ]);
      res.json({ levels, groups, teachers });
    } catch {
      res.status(500).json({ error: "Failed to fetch audience options" });
    }
  },
);

// ── GET /api/requests ───────────────────────────────────────────────────────

router.get(
  "/requests",
  requireAuth,
  requireAccess({ roles: ["admin", "branch_manager", "parent"], permission: "requests" }),
  async (req: Request, res: Response) => {
    try {
      const user = (req as Request & { user: AuthUser }).user;

      if (!isPrimaryAdmin(user) && user.role !== "parent" && user.branchId == null) {
        res.json([]);
        return;
      }

      const items = await db
        .select({
          id: activityRequestsTable.id,
          title: activityRequestsTable.title,
          titleAr: activityRequestsTable.titleAr,
          description: activityRequestsTable.description,
          descriptionAr: activityRequestsTable.descriptionAr,
          date: activityRequestsTable.date,
          requiredItems: activityRequestsTable.requiredItems,
          requiredItemsAr: activityRequestsTable.requiredItemsAr,
          cost: activityRequestsTable.cost,
          authorId: activityRequestsTable.authorId,
          authorName: usersTable.name,
          authorBranchId: usersTable.branchId,
          authorRole: usersTable.role,
          authorCustomRoleId: usersTable.customRoleId,
          targetType: activityRequestsTable.targetType,
          targetId: activityRequestsTable.targetId,
          createdAt: activityRequestsTable.createdAt,
        })
        .from(activityRequestsTable)
        .leftJoin(usersTable, eq(activityRequestsTable.authorId, usersTable.id))
        .orderBy(desc(activityRequestsTable.createdAt));

      let filtered = items;
      if (user.role === "parent") {
        const relevant = await getParentRelevantRequestIds(user.id);
        filtered = items.filter((i) => relevant.includes(i.id));
      } else if (!isPrimaryAdmin(user)) {
        const checks = await Promise.all(items.map((i) => isRequestAccessibleToStaff(user, i)));
        filtered = items.filter((_, idx) => checks[idx]);
      }

      const enriched = await Promise.all(
        filtered.map(async (item) => {
          const consents = await db
            .select({ status: activityConsentsTable.status, parentId: activityConsentsTable.parentId })
            .from(activityConsentsTable)
            .where(eq(activityConsentsTable.requestId, item.id));

          const approved = consents.filter((c) => c.status === "approved").length;
          const declined = consents.filter((c) => c.status === "declined").length;

          let myConsentStatus: string | null = null;
          if (user.role === "parent") {
            const mine = consents.find((c) => c.parentId === user.id);
            myConsentStatus = mine?.status ?? null;
          }

          const targetLabel = await resolveTargetLabel(item.targetType, item.targetId);
          const { authorBranchId: _ab, authorRole: _ar, authorCustomRoleId: _ac, ...cleanItem } = item;

          return {
            ...cleanItem,
            approvedCount: approved,
            declinedCount: declined,
            totalResponses: consents.length,
            myConsentStatus,
            targetLabel,
          };
        }),
      );

      res.json(enriched);
    } catch {
      res.status(500).json({ error: "Failed to fetch requests" });
    }
  },
);

// ── GET /api/requests/:id/consents ─────────────────────────────────────────

router.get(
  "/requests/:id/consents",
  requireAuth,
  requireAccess({ roles: ["admin", "branch_manager"], permission: "requests" }),
  async (req: Request, res: Response) => {
    const user = (req as Request & { user: AuthUser }).user;
    const id = Number.parseInt(req.params.id as string, 10);
    if (Number.isNaN(id)) return void res.status(400).json({ error: "Invalid id" });

    try {
      const [requestRow] = await db
        .select()
        .from(activityRequestsTable)
        .where(eq(activityRequestsTable.id, id));
      if (!requestRow || !(await isRequestAccessibleToStaff(user, requestRow))) {
        return void res.status(404).json({ error: "Request not found" });
      }

      const consents = await db
        .select({
          id: activityConsentsTable.id,
          parentId: activityConsentsTable.parentId,
          parentName: usersTable.name,
          parentBranchId: usersTable.branchId,
          status: activityConsentsTable.status,
          respondedAt: activityConsentsTable.respondedAt,
        })
        .from(activityConsentsTable)
        .leftJoin(usersTable, eq(activityConsentsTable.parentId, usersTable.id))
        .where(eq(activityConsentsTable.requestId, id));

      if (isPrimaryAdmin(user)) {
        res.json(consents.map(({ parentBranchId: _pb, ...c }) => c));
        return;
      }

      const branchStudents = await db
        .select({ parentId: studentsTable.parentId })
        .from(studentsTable)
        .where(eq(studentsTable.branchId, user.branchId!));
      const branchParentIds = new Set(
        branchStudents.map((s) => s.parentId).filter((pid): pid is number => pid != null),
      );

      const scoped = consents
        .filter((c) => c.parentBranchId === user.branchId || branchParentIds.has(c.parentId))
        .map(({ parentBranchId: _pb, ...c }) => c);

      res.json(scoped);
    } catch {
      res.status(500).json({ error: "Failed to fetch consents" });
    }
  },
);

// ── POST /api/requests ──────────────────────────────────────────────────────

router.post(
  "/requests",
  requireAuth,
  requireAccess({ roles: ["admin", "branch_manager"], permission: "requests" }),
  async (req: Request, res: Response) => {
    const user = (req as Request & { user: AuthUser }).user;
    if (!isPrimaryAdmin(user) && user.branchId == null) {
      return void res.status(403).json({ error: "Forbidden" });
    }

    const { title, titleAr, description, descriptionAr, date, requiredItems, requiredItemsAr, cost, targetType, targetId } =
      req.body ?? {};
    if (!title || !description || !date) {
      return void res.status(400).json({ error: "title, description, date are required" });
    }

    const validTargetTypes = ["all", "level", "group", "teacher"];
    const resolvedTargetType = validTargetTypes.includes(targetType) ? targetType : "all";
    const resolvedTargetId =
      resolvedTargetType !== "all" && targetId != null && targetId !== ""
        ? Number.parseInt(String(targetId), 10)
        : null;

    if (resolvedTargetType !== "all") {
      if (resolvedTargetId == null || Number.isNaN(resolvedTargetId)) {
        return void res.status(400).json({ error: "Valid targetId is required for targeted requests" });
      }
      if (resolvedTargetType === "group") {
        const group = await getAccessibleGroup(user, resolvedTargetId, { allowPsychologistAny: true });
        if (!group) return void res.status(404).json({ error: "Group not found" });
      } else if (resolvedTargetType === "teacher") {
        const [teacher] = await db
          .select({ id: usersTable.id, role: usersTable.role, branchId: usersTable.branchId })
          .from(usersTable)
          .where(eq(usersTable.id, resolvedTargetId));
        if (!teacher || teacher.role !== "teacher") {
          return void res.status(404).json({ error: "Teacher not found" });
        }
        if (!isPrimaryAdmin(user) && teacher.branchId !== user.branchId) {
          return void res.status(404).json({ error: "Teacher not found" });
        }
      } else if (resolvedTargetType === "level") {
        const [level] = await db
          .select({ id: levelsTable.id })
          .from(levelsTable)
          .where(eq(levelsTable.id, resolvedTargetId));
        if (!level) return void res.status(404).json({ error: "Level not found" });
      }
    }

    const items = Array.isArray(requiredItems) ? requiredItems.filter((i: unknown) => typeof i === "string" && i.trim()) : [];
    const itemsAr = Array.isArray(requiredItemsAr) ? requiredItemsAr.filter((i: unknown) => typeof i === "string" && i.trim()) : [];

    try {
      const [item] = await db
        .insert(activityRequestsTable)
        .values({
          title,
          titleAr: titleAr?.trim() || null,
          description,
          descriptionAr: descriptionAr?.trim() || null,
          date,
          requiredItems: items,
          requiredItemsAr: itemsAr,
          cost: cost ? Number.parseInt(String(cost), 10) : null,
          authorId: user.id,
          targetType: resolvedTargetType,
          targetId: resolvedTargetId,
        })
        .returning();
      res.status(201).json(item);
    } catch {
      res.status(500).json({ error: "Failed to create request" });
    }
  },
);

// ── DELETE /api/requests/:id ────────────────────────────────────────────────

router.delete(
  "/requests/:id",
  requireAuth,
  requireAccess({ roles: ["admin", "branch_manager"], permission: "requests" }),
  async (req: Request, res: Response) => {
    const user = (req as Request & { user: AuthUser }).user;
    const id = Number.parseInt(req.params.id as string, 10);
    if (Number.isNaN(id)) return void res.status(400).json({ error: "Invalid id" });

    try {
      const [existing] = await db
        .select()
        .from(activityRequestsTable)
        .where(eq(activityRequestsTable.id, id));
      if (!existing) return void res.status(404).json({ error: "Request not found" });

      if (!isPrimaryAdmin(user)) {
        const accessible = await isRequestAccessibleToStaff(user, existing);
        if (!accessible) return void res.status(404).json({ error: "Request not found" });
        if (existing.authorId !== user.id) {
          if (existing.authorId == null) {
            return void res.status(404).json({ error: "Request not found" });
          }
          const [author] = await db
            .select({ branchId: usersTable.branchId, role: usersTable.role, customRoleId: usersTable.customRoleId })
            .from(usersTable)
            .where(eq(usersTable.id, existing.authorId));
          if (!author || (author.role === "admin" && author.customRoleId == null) || author.branchId !== user.branchId) {
            return void res.status(404).json({ error: "Request not found" });
          }
        }
      }

      await db.delete(activityRequestsTable).where(eq(activityRequestsTable.id, id));
      res.json({ success: true });
    } catch {
      res.status(500).json({ error: "Failed to delete request" });
    }
  },
);

// ── POST /api/requests/:id/consent ─────────────────────────────────────────

router.post(
  "/requests/:id/consent",
  requireAuth,
  requireAccess({ roles: ["parent"], permission: "requests" }),
  async (req: Request, res: Response) => {
    const user = (req as Request & { user: AuthUser }).user;
    const requestId = Number.parseInt(req.params.id as string, 10);
    if (Number.isNaN(requestId)) return void res.status(400).json({ error: "Invalid id" });

    const { status } = req.body ?? {};
    if (!["approved", "declined"].includes(status)) {
      return void res.status(400).json({ error: "status must be 'approved' or 'declined'" });
    }

    try {
      const [existing] = await db
        .select({ id: activityRequestsTable.id })
        .from(activityRequestsTable)
        .where(eq(activityRequestsTable.id, requestId));
      if (!existing) return void res.status(404).json({ error: "Request not found" });

      const relevantIds = await getParentRelevantRequestIds(user.id);
      if (!relevantIds.includes(requestId)) {
        return void res.status(404).json({ error: "Request not found" });
      }

      await db
        .delete(activityConsentsTable)
        .where(and(eq(activityConsentsTable.requestId, requestId), eq(activityConsentsTable.parentId, user.id)));

      const [consent] = await db
        .insert(activityConsentsTable)
        .values({ requestId, parentId: user.id, status })
        .returning();

      res.status(201).json(consent);
    } catch {
      res.status(500).json({ error: "Failed to submit consent" });
    }
  },
);

export default router;
