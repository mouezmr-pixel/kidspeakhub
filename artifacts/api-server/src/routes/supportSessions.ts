import { Router, type IRouter, type Request, type Response } from "express";
import { eq, desc, and, inArray } from "drizzle-orm";
import {
  db,
  supportSessionsTable,
  groupsTable,
  usersTable,
  groupStudentsTable,
} from "@workspace/db";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { getAccessibleGroup, getAccessibleStudent, isPrimaryAdmin } from "../lib/ownership";

const router: IRouter = Router();

// ── GET /support-sessions/groups ─────────────────────────────────────────
// Returns active groups scoped to user's branch so psychologist/admin can pick one
router.get(
  "/support-sessions/groups",
  requireAuth,
  requireAccess({
    roles: ["psychologist", "admin"],
    permission: ["psychologist_sessions", "consultations"],
  }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;

    if (!isPrimaryAdmin(user) && user.branchId == null) {
      res.json([]);
      return;
    }

    const baseQuery = db
      .select({
        id: groupsTable.id,
        name: groupsTable.name,
        schedule: groupsTable.schedule,
        teacherId: groupsTable.teacherId,
      })
      .from(groupsTable);

    const groups = isPrimaryAdmin(user)
      ? await baseQuery.orderBy(groupsTable.name)
      : await baseQuery.where(eq(groupsTable.branchId, user.branchId!)).orderBy(groupsTable.name);

    const enriched = await Promise.all(
      groups.map(async (g) => {
        const teacher = g.teacherId
          ? await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, g.teacherId)).then((r) => r[0])
          : null;
        return { ...g, teacherName: teacher?.name ?? null };
      }),
    );
    res.json(enriched);
  },
);

// ── GET /support-sessions ─────────────────────────────────────────────────
// Psychologist: own sessions in branch; Teacher: their groups in branch; Primary Admin: all
router.get(
  "/support-sessions",
  requireAuth,
  requireAccess({
    roles: ["admin", "psychologist", "teacher"],
    permission: ["psychologist_sessions", "groups"],
  }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;

    let rows: (typeof supportSessionsTable.$inferSelect)[];

    if (isPrimaryAdmin(user)) {
      rows = await db.select().from(supportSessionsTable).orderBy(desc(supportSessionsTable.sessionDate));
    } else if (user.branchId == null) {
      res.json([]);
      return;
    } else if (user.role === "psychologist") {
      const joined = await db
        .select({ session: supportSessionsTable })
        .from(supportSessionsTable)
        .innerJoin(groupsTable, eq(supportSessionsTable.groupId, groupsTable.id))
        .where(
          and(
            eq(supportSessionsTable.psychologistId, user.id),
            eq(groupsTable.branchId, user.branchId),
          ),
        )
        .orderBy(desc(supportSessionsTable.sessionDate));
      rows = joined.map((j) => j.session);
    } else if (user.role === "teacher") {
      const teacherGroups = await db
        .select({ id: groupsTable.id })
        .from(groupsTable)
        .where(and(eq(groupsTable.teacherId, user.id), eq(groupsTable.branchId, user.branchId)));
      const groupIds = teacherGroups.map((g) => g.id);
      if (!groupIds.length) {
        res.json([]);
        return;
      }
      rows = await db
        .select()
        .from(supportSessionsTable)
        .where(inArray(supportSessionsTable.groupId, groupIds))
        .orderBy(desc(supportSessionsTable.sessionDate));
    } else {
      const joined = await db
        .select({ session: supportSessionsTable })
        .from(supportSessionsTable)
        .innerJoin(groupsTable, eq(supportSessionsTable.groupId, groupsTable.id))
        .where(eq(groupsTable.branchId, user.branchId))
        .orderBy(desc(supportSessionsTable.sessionDate));
      rows = joined.map((j) => j.session);
    }

    const enriched = await Promise.all(
      rows.map(async (s) => {
        const [group, psychologist] = await Promise.all([
          db.select({ name: groupsTable.name }).from(groupsTable).where(eq(groupsTable.id, s.groupId)).then((r) => r[0]),
          db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, s.psychologistId)).then((r) => r[0]),
        ]);
        return {
          ...s,
          groupName: group?.name ?? "Unknown",
          psychologistName: psychologist?.name ?? "Unknown",
        };
      }),
    );
    res.json(enriched);
  },
);

// ── GET /support-sessions/for-group/:groupId ──────────────────────────────
router.get(
  "/support-sessions/for-group/:groupId",
  requireAuth,
  requireAccess({
    roles: ["psychologist", "admin", "teacher"],
    permission: ["psychologist_sessions", "groups"],
  }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const groupId = Number.parseInt(req.params.groupId as string, 10);
    if (Number.isNaN(groupId)) {
      res.status(400).json({ error: "Invalid groupId" });
      return;
    }

    const group = await getAccessibleGroup(user, groupId, { allowPsychologistAny: true });
    if (!group) {
      res.status(404).json({ error: "Group not found" });
      return;
    }

    const rows = await db
      .select()
      .from(supportSessionsTable)
      .where(eq(supportSessionsTable.groupId, groupId))
      .orderBy(desc(supportSessionsTable.sessionDate));

    const enriched = await Promise.all(
      rows.map(async (s) => {
        const psychologist = await db
          .select({ name: usersTable.name })
          .from(usersTable)
          .where(eq(usersTable.id, s.psychologistId))
          .then((r) => r[0]);
        return { ...s, psychologistName: psychologist?.name ?? "Unknown" };
      }),
    );
    res.json(enriched);
  },
);

// ── GET /support-sessions/for-student/:studentId ──────────────────────────
router.get(
  "/support-sessions/for-student/:studentId",
  requireAuth,
  requireAccess({
    roles: ["admin", "psychologist", "teacher", "parent"],
    permission: ["psychologist_sessions", "groups", "students"],
  }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const studentId = Number.parseInt(req.params.studentId as string, 10);
    if (Number.isNaN(studentId)) {
      res.status(400).json({ error: "Invalid studentId" });
      return;
    }

    const student = await getAccessibleStudent(user, studentId);
    if (!student) {
      res.status(404).json({ error: "Student not found" });
      return;
    }

    const memberships = await db
      .select({ groupId: groupStudentsTable.groupId })
      .from(groupStudentsTable)
      .where(eq(groupStudentsTable.studentId, studentId));

    if (!memberships.length) {
      res.json([]);
      return;
    }

    const groupIds = memberships.map((m) => m.groupId);
    const rows = await db
      .select()
      .from(supportSessionsTable)
      .where(inArray(supportSessionsTable.groupId, groupIds))
      .orderBy(desc(supportSessionsTable.sessionDate));

    const enriched = await Promise.all(
      rows.map(async (s) => {
        const [group, psychologist] = await Promise.all([
          db.select({ name: groupsTable.name }).from(groupsTable).where(eq(groupsTable.id, s.groupId)).then((r) => r[0]),
          db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, s.psychologistId)).then((r) => r[0]),
        ]);
        return {
          ...s,
          groupName: group?.name ?? null,
          psychologistName: psychologist?.name ?? null,
          sessionKind: "group_support",
          title: s.topic,
        };
      }),
    );
    res.json(enriched);
  },
);

// ── POST /support-sessions ────────────────────────────────────────────────
router.post(
  "/support-sessions",
  requireAuth,
  requireAccess({
    roles: ["psychologist", "admin"],
    permission: "psychologist_sessions",
  }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;

    const { groupId, sessionDate, sessionTime, topic, teacherNote } = req.body ?? {};
    const parsedGroupId = Number.parseInt(String(groupId ?? ""), 10);
    if (!Number.isInteger(parsedGroupId) || parsedGroupId <= 0 || !sessionDate || !topic?.trim()) {
      res.status(400).json({ error: "groupId, sessionDate, and topic are required" });
      return;
    }

    const group = await getAccessibleGroup(user, parsedGroupId, { allowPsychologistAny: true });
    if (!group) {
      res.status(404).json({ error: "Group not found" });
      return;
    }

    const psychologist = await db
      .select({ payPerSession: usersTable.payPerSession })
      .from(usersTable)
      .where(eq(usersTable.id, user.id))
      .then((r) => r[0]);

    const rateAmount = psychologist?.payPerSession ?? null;

    const [session] = await db
      .insert(supportSessionsTable)
      .values({
        psychologistId: user.id,
        groupId: parsedGroupId,
        sessionDate,
        sessionTime: sessionTime?.trim() || null,
        topic: topic.trim(),
        teacherNote: teacherNote?.trim() || null,
        status: "scheduled",
        rateAmount,
      })
      .returning();

    res.status(201).json({ ...session, groupName: group.name ?? null });
  },
);

// ── PATCH /support-sessions/:id ───────────────────────────────────────────
router.patch(
  "/support-sessions/:id",
  requireAuth,
  requireAccess({
    roles: ["psychologist", "admin"],
    permission: "psychologist_sessions",
  }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const id = Number.parseInt(req.params.id as string, 10);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }

    const [existing] = await db.select().from(supportSessionsTable).where(eq(supportSessionsTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    const group = await getAccessibleGroup(user, existing.groupId, { allowPsychologistAny: true });
    if (!group) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    if (!isPrimaryAdmin(user) && user.role === "psychologist" && existing.psychologistId !== user.id) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    const { status, topic, teacherNote, sessionDate, sessionTime } = req.body ?? {};
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (status !== undefined) updates.status = status;
    if (topic !== undefined) updates.topic = topic.trim();
    if (teacherNote !== undefined) updates.teacherNote = teacherNote?.trim() || null;
    if (sessionDate !== undefined) updates.sessionDate = sessionDate;
    if (sessionTime !== undefined) updates.sessionTime = sessionTime?.trim() || null;

    const [updated] = await db
      .update(supportSessionsTable)
      .set(updates)
      .where(eq(supportSessionsTable.id, id))
      .returning();
    res.json(updated);
  },
);

// ── DELETE /support-sessions/:id ──────────────────────────────────────────
router.delete(
  "/support-sessions/:id",
  requireAuth,
  requireAccess({
    roles: ["psychologist", "admin"],
    permission: "psychologist_sessions",
  }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const id = Number.parseInt(req.params.id as string, 10);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }

    const [existing] = await db.select().from(supportSessionsTable).where(eq(supportSessionsTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    const group = await getAccessibleGroup(user, existing.groupId, { allowPsychologistAny: true });
    if (!group) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    if (!isPrimaryAdmin(user) && user.role === "psychologist" && existing.psychologistId !== user.id) {
      res.status(404).json({ error: "Not found" });
      return;
    }

    await db.delete(supportSessionsTable).where(eq(supportSessionsTable.id, id));
    res.json({ message: "Deleted" });
  },
);

export default router;
