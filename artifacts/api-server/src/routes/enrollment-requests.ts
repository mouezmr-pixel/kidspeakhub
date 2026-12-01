import { Router, type Request, type Response } from "express";
import { db, enrollmentRequestsTable, studentsTable, usersTable, paymentsTable, levelsTable } from "@workspace/db";
import { eq, desc, and } from "drizzle-orm";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { isPrimaryAdmin, resolveBranchIdForWrite } from "../lib/ownership";

const router = Router();

async function isParentInBranch(parentId: number, branchId: number): Promise<boolean> {
  const [parentRow] = await db
    .select({ branchId: usersTable.branchId })
    .from(usersTable)
    .where(eq(usersTable.id, parentId));
  if (parentRow?.branchId === branchId) return true;

  const [branchStudent] = await db
    .select({ id: studentsTable.id })
    .from(studentsTable)
    .where(and(eq(studentsTable.parentId, parentId), eq(studentsTable.branchId, branchId)))
    .limit(1);
  return Boolean(branchStudent);
}

// GET /api/enrollment-requests — primary admin: all, branch staff: branch parents, parent: own
router.get(
  "/enrollment-requests",
  requireAuth,
  requireAccess({ roles: ["admin", "branch_manager", "parent"], permission: ["enrollment_requests", "students"] }),
  async (req: Request, res: Response) => {
    const user = (req as Request & { user: AuthUser }).user;

    try {
      if (!isPrimaryAdmin(user) && user.role !== "parent" && user.branchId == null) {
        res.json([]);
        return;
      }

      const rows = await db
        .select({
          id: enrollmentRequestsTable.id,
          parentId: enrollmentRequestsTable.parentId,
          parentName: usersTable.name,
          parentBranchId: usersTable.branchId,
          studentName: enrollmentRequestsTable.studentName,
          dateOfBirth: enrollmentRequestsTable.dateOfBirth,
          notes: enrollmentRequestsTable.notes,
          status: enrollmentRequestsTable.status,
          adminNotes: enrollmentRequestsTable.adminNotes,
          createdAt: enrollmentRequestsTable.createdAt,
        })
        .from(enrollmentRequestsTable)
        .leftJoin(usersTable, eq(enrollmentRequestsTable.parentId, usersTable.id))
        .where(user.role === "parent" ? eq(enrollmentRequestsTable.parentId, user.id) : undefined)
        .orderBy(desc(enrollmentRequestsTable.createdAt));

      if (user.role === "parent" || isPrimaryAdmin(user)) {
        res.json(rows.map(({ parentBranchId: _pb, ...r }) => r));
        return;
      }

      const branchStudents = await db
        .select({ parentId: studentsTable.parentId })
        .from(studentsTable)
        .where(eq(studentsTable.branchId, user.branchId!));
      const branchParentIds = new Set(
        branchStudents.map((s) => s.parentId).filter((pid): pid is number => pid != null),
      );

      const scoped = rows
        .filter((r) => r.parentBranchId === user.branchId || branchParentIds.has(r.parentId))
        .map(({ parentBranchId: _pb, ...r }) => r);

      res.json(scoped);
    } catch {
      res.status(500).json({ error: "Failed to fetch enrollment requests" });
    }
  },
);

// POST /api/enrollment-requests — parent creates
router.post(
  "/enrollment-requests",
  requireAuth,
  requireAccess({ roles: ["parent"], permission: ["enrollment_requests", "students"] }),
  async (req: Request, res: Response) => {
    const user = (req as Request & { user: AuthUser }).user;

    const { studentName, dateOfBirth, notes } = req.body ?? {};
    if (!studentName || typeof studentName !== "string" || !studentName.trim()) {
      return void res.status(400).json({ error: "studentName is required" });
    }

    try {
      const [item] = await db
        .insert(enrollmentRequestsTable)
        .values({
          parentId: user.id,
          studentName: studentName.trim(),
          dateOfBirth: dateOfBirth || null,
          notes: notes || null,
          status: "pending",
        })
        .returning();
      res.status(201).json(item);
    } catch {
      res.status(500).json({ error: "Failed to create enrollment request" });
    }
  },
);

// POST /api/enrollment-requests/:id/approve — admin/branch_manager approves → creates student
router.post(
  "/enrollment-requests/:id/approve",
  requireAuth,
  requireAccess({ roles: ["admin", "branch_manager"], permission: ["enrollment_requests", "students"] }),
  async (req: Request, res: Response) => {
    const user = (req as Request & { user: AuthUser }).user;

    const id = Number.parseInt(req.params.id as string, 10);
    if (Number.isNaN(id)) return void res.status(400).json({ error: "Invalid id" });

    const { adminNotes, levelId, branchId } = req.body ?? {};

    try {
      const [request] = await db
        .select()
        .from(enrollmentRequestsTable)
        .where(eq(enrollmentRequestsTable.id, id));

      if (!request) return void res.status(404).json({ error: "Request not found" });

      if (!isPrimaryAdmin(user)) {
        if (user.branchId == null || !(await isParentInBranch(request.parentId, user.branchId))) {
          return void res.status(404).json({ error: "Request not found" });
        }
      }

      if (request.status !== "pending") return void res.status(400).json({ error: "Request is not pending" });

      let targetBranchId: number | null = user.branchId ?? null;
      if (isPrimaryAdmin(user)) {
        const parsedBodyBranch = branchId != null && branchId !== "" ? Number.parseInt(String(branchId), 10) : null;
        const [parentRow] = await db
          .select({ branchId: usersTable.branchId })
          .from(usersTable)
          .where(eq(usersTable.id, request.parentId));
        targetBranchId = await resolveBranchIdForWrite(
          user,
          Number.isInteger(parsedBodyBranch) ? parsedBodyBranch : (parentRow?.branchId ?? null),
        );
      }

      if (targetBranchId == null) {
        return void res.status(400).json({ error: "branchId is required when approving an enrollment request" });
      }

      const [student] = await db
        .insert(studentsTable)
        .values({
          name: request.studentName,
          parentId: request.parentId,
          branchId: targetBranchId,
          dateOfBirth: request.dateOfBirth || undefined,
          enrollmentDate: new Date().toISOString().split("T")[0],
          levelId: levelId ? Number.parseInt(String(levelId), 10) : null,
          notes: request.notes || null,
          behavioralFlags: [],
        })
        .returning();

      await db
        .update(enrollmentRequestsTable)
        .set({ status: "approved", adminNotes: adminNotes || null, updatedAt: new Date() })
        .where(eq(enrollmentRequestsTable.id, id));

      let payment = null;
      const parsedLevelId = levelId ? Number.parseInt(String(levelId), 10) : null;
      if (parsedLevelId && !Number.isNaN(parsedLevelId)) {
        const [level] = await db
          .select({ id: levelsTable.id, price: levelsTable.price })
          .from(levelsTable)
          .where(eq(levelsTable.id, parsedLevelId));

        if (level) {
          const dueDate = new Date();
          dueDate.setDate(dueDate.getDate() + 30);
          const [newPayment] = await db
            .insert(paymentsTable)
            .values({
              studentId: student.id,
              levelId: level.id,
              amountDue: level.price,
              amountPaid: 0,
              status: "pending",
              dueDate: dueDate.toISOString().split("T")[0],
            })
            .returning();
          payment = newPayment;
        }
      }

      res.json({ success: true, student, payment });
    } catch {
      res.status(500).json({ error: "Failed to approve enrollment request" });
    }
  },
);

// POST /api/enrollment-requests/:id/reject — admin/branch_manager rejects
router.post(
  "/enrollment-requests/:id/reject",
  requireAuth,
  requireAccess({ roles: ["admin", "branch_manager"], permission: ["enrollment_requests", "students"] }),
  async (req: Request, res: Response) => {
    const user = (req as Request & { user: AuthUser }).user;

    const id = Number.parseInt(req.params.id as string, 10);
    if (Number.isNaN(id)) return void res.status(400).json({ error: "Invalid id" });

    const { adminNotes } = req.body ?? {};

    try {
      const [request] = await db
        .select()
        .from(enrollmentRequestsTable)
        .where(eq(enrollmentRequestsTable.id, id));

      if (!request) return void res.status(404).json({ error: "Request not found" });

      if (!isPrimaryAdmin(user)) {
        if (user.branchId == null || !(await isParentInBranch(request.parentId, user.branchId))) {
          return void res.status(404).json({ error: "Request not found" });
        }
      }

      await db
        .update(enrollmentRequestsTable)
        .set({ status: "rejected", adminNotes: adminNotes || null, updatedAt: new Date() })
        .where(eq(enrollmentRequestsTable.id, id));

      res.json({ success: true });
    } catch {
      res.status(500).json({ error: "Failed to reject enrollment request" });
    }
  },
);

export default router;
