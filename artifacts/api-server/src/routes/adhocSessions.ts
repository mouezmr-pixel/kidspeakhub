import { Router, type IRouter, type Request, type Response } from "express";
import { eq, desc, inArray } from "drizzle-orm";
import { db, adhocSessionsTable, studentsTable, usersTable } from "@workspace/db";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { getAccessibleStudent, isPrimaryAdmin } from "../lib/ownership";

const router: IRouter = Router();

const requireAdhocAccess = requireAccess({
  roles: ["admin", "psychologist"],
  permission: ["psychologist_sessions", "psychologist_earnings"],
});

// GET /adhoc-sessions/my — psychologist sees their ad-hoc sessions (branch-scoped)
router.get("/adhoc-sessions/my", requireAuth, requireAdhocAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;

  if (!isPrimaryAdmin(user) && user.branchId == null) {
    res.json([]);
    return;
  }

  let targetUserId = user.id;
  if (isPrimaryAdmin(user) || user.role === "admin") {
    const rawPsychId = req.query.psychologistId;
    if (rawPsychId !== undefined && String(rawPsychId).trim() !== "") {
      const parsedPsychId = Number.parseInt(String(rawPsychId), 10);
      if (!Number.isInteger(parsedPsychId) || parsedPsychId <= 0) {
        res.status(400).json({ error: "Invalid psychologistId" });
        return;
      }
      if (!isPrimaryAdmin(user)) {
        const [targetUser] = await db
          .select({ id: usersTable.id, branchId: usersTable.branchId })
          .from(usersTable)
          .where(eq(usersTable.id, parsedPsychId));
        if (!targetUser || targetUser.branchId !== user.branchId) {
          res.status(404).json({ error: "Psychologist not found" });
          return;
        }
      }
      targetUserId = parsedPsychId;
    }
  }

  const rows = await db
    .select()
    .from(adhocSessionsTable)
    .where(eq(adhocSessionsTable.psychologistId, targetUserId))
    .orderBy(desc(adhocSessionsTable.sessionDate));

  if (rows.length === 0) {
    res.json([]);
    return;
  }

  const studentIds = [...new Set(rows.map((r) => r.studentId))];
  const students = await db
    .select({
      id: studentsTable.id,
      name: studentsTable.name,
      profilePicture: studentsTable.profilePicture,
      branchId: studentsTable.branchId,
    })
    .from(studentsTable)
    .where(inArray(studentsTable.id, studentIds));

  const studentMap = new Map(students.map((s) => [s.id, s]));

  const scopedRows = isPrimaryAdmin(user)
    ? rows
    : rows.filter((r) => studentMap.get(r.studentId)?.branchId === user.branchId);

  const enriched = scopedRows.map((s) => {
    const student = studentMap.get(s.studentId);
    return {
      ...s,
      studentName: student?.name ?? "Unknown",
      studentPicture: student?.profilePicture ?? null,
    };
  });

  res.json(enriched);
});

// POST /adhoc-sessions — psychologist/admin creates a one-off session for an accessible student
router.post("/adhoc-sessions", requireAuth, requireAdhocAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;

  if (!isPrimaryAdmin(user) && user.branchId == null) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const { studentId, sessionDate, durationMinutes, title, notes } = (req.body ?? {}) as {
    studentId?: unknown;
    sessionDate?: unknown;
    durationMinutes?: unknown;
    title?: unknown;
    notes?: unknown;
  };

  const parsedStudentId = Number.parseInt(String(studentId ?? ""), 10);
  if (!Number.isInteger(parsedStudentId) || parsedStudentId <= 0 || typeof sessionDate !== "string" || !sessionDate.trim()) {
    res.status(400).json({ error: "studentId and sessionDate are required" });
    return;
  }

  const student = await getAccessibleStudent(user, parsedStudentId);
  if (!student) {
    res.status(404).json({ error: "Student not found" });
    return;
  }

  let parsedDuration: number | null = null;
  if (durationMinutes !== undefined && durationMinutes !== null && String(durationMinutes).trim() !== "") {
    const n = Number.parseInt(String(durationMinutes), 10);
    if (!Number.isInteger(n) || n <= 0) {
      res.status(400).json({ error: "Invalid durationMinutes" });
      return;
    }
    parsedDuration = n;
  }

  const [session] = await db
    .insert(adhocSessionsTable)
    .values({
      psychologistId: user.id,
      studentId: parsedStudentId,
      sessionDate: sessionDate.trim(),
      durationMinutes: parsedDuration,
      title: typeof title === "string" && title.trim() ? title.trim() : null,
      notes: typeof notes === "string" && notes.trim() ? notes.trim() : null,
    })
    .returning();

  res.status(201).json({ ...session });
});

// DELETE /adhoc-sessions/:id — psychologist deletes own session; primary admin deletes any; branch admin deletes within branch
router.delete("/adhoc-sessions/:id", requireAuth, requireAdhocAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const id = Number.parseInt(req.params.id as string, 10);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const [session] = await db.select().from(adhocSessionsTable).where(eq(adhocSessionsTable.id, id));
  if (!session) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  if (!isPrimaryAdmin(user)) {
    if (user.branchId == null) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (user.role !== "admin" && session.psychologistId !== user.id) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const student = await getAccessibleStudent(user, session.studentId);
    if (!student) {
      res.status(404).json({ error: "Not found" });
      return;
    }
  }

  await db.delete(adhocSessionsTable).where(eq(adhocSessionsTable.id, id));
  res.json({ message: "Deleted" });
});

export default router;
