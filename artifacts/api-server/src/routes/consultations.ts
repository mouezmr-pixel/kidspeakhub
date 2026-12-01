import { Router, type IRouter, type Request, type Response } from "express";
import { eq, desc, and } from "drizzle-orm";
import { db, consultationsTable, usersTable, studentsTable } from "@workspace/db";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { getAccessibleStudent, isPrimaryAdmin } from "../lib/ownership";

const router: IRouter = Router();

const CONSULTATION_FIELDS = {
  id: consultationsTable.id,
  parentId: consultationsTable.parentId,
  parentName: usersTable.name,
  parentEmail: usersTable.email,
  parentBranchId: usersTable.branchId,
  studentId: consultationsTable.studentId,
  studentName: studentsTable.name,
  studentBranchId: studentsTable.branchId,
  type: consultationsTable.type,
  status: consultationsTable.status,
  parentNotes: consultationsTable.parentNotes,
  price: consultationsTable.price,
  adminDescription: consultationsTable.adminDescription,
  psychologistSummary: consultationsTable.psychologistSummary,
  scheduledDate: consultationsTable.scheduledDate,
  initiatedBy: consultationsTable.initiatedBy,
  psychologistId: consultationsTable.psychologistId,
  createdAt: consultationsTable.createdAt,
  updatedAt: consultationsTable.updatedAt,
  approvedAt: consultationsTable.approvedAt,
  completedAt: consultationsTable.completedAt,
};

function formatRow(r: any) {
  const { parentBranchId: _pb, studentBranchId: _sb, ...rest } = r;
  return {
    ...rest,
    price: rest.price != null ? parseFloat(rest.price) : null,
    createdAt: rest.createdAt?.toISOString() ?? null,
    updatedAt: rest.updatedAt?.toISOString() ?? null,
    approvedAt: rest.approvedAt?.toISOString() ?? null,
    completedAt: rest.completedAt?.toISOString() ?? null,
  };
}

async function isParentAccessibleToStaff(user: AuthUser, parentId: number): Promise<boolean> {
  if (isPrimaryAdmin(user)) return true;
  if (user.branchId == null) return false;

  const [parentRow] = await db
    .select({ id: usersTable.id, role: usersTable.role, branchId: usersTable.branchId })
    .from(usersTable)
    .where(eq(usersTable.id, parentId));

  if (!parentRow || parentRow.role !== "parent") return false;
  if (parentRow.branchId === user.branchId) return true;

  const [branchStudent] = await db
    .select({ id: studentsTable.id })
    .from(studentsTable)
    .where(and(eq(studentsTable.parentId, parentId), eq(studentsTable.branchId, user.branchId)))
    .limit(1);

  return Boolean(branchStudent);
}

async function canAccessConsultation(
  user: AuthUser,
  consultation: typeof consultationsTable.$inferSelect,
): Promise<boolean> {
  if (isPrimaryAdmin(user)) return true;
  if (user.role === "parent") return consultation.parentId === user.id;
  if (user.branchId == null) return false;

  if (consultation.studentId != null) {
    const student = await getAccessibleStudent(user, consultation.studentId);
    return Boolean(student);
  }
  return isParentAccessibleToStaff(user, consultation.parentId);
}

// ── GET /api/consultations ──
router.get(
  "/consultations",
  requireAuth,
  requireAccess({ roles: ["admin", "psychologist", "parent"], permission: "consultations" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;

    let rows: any[];

    if (user.role === "parent") {
      rows = await db
        .select(CONSULTATION_FIELDS)
        .from(consultationsTable)
        .leftJoin(usersTable, eq(consultationsTable.parentId, usersTable.id))
        .leftJoin(studentsTable, eq(consultationsTable.studentId, studentsTable.id))
        .where(eq(consultationsTable.parentId, user.id))
        .orderBy(desc(consultationsTable.createdAt));
    } else if (isPrimaryAdmin(user)) {
      rows = await db
        .select(CONSULTATION_FIELDS)
        .from(consultationsTable)
        .leftJoin(usersTable, eq(consultationsTable.parentId, usersTable.id))
        .leftJoin(studentsTable, eq(consultationsTable.studentId, studentsTable.id))
        .orderBy(desc(consultationsTable.createdAt));
    } else {
      if (user.branchId == null) {
        res.json([]);
        return;
      }

      const allRows = await db
        .select(CONSULTATION_FIELDS)
        .from(consultationsTable)
        .leftJoin(usersTable, eq(consultationsTable.parentId, usersTable.id))
        .leftJoin(studentsTable, eq(consultationsTable.studentId, studentsTable.id))
        .orderBy(desc(consultationsTable.createdAt));

      const branchStudents = await db
        .select({ parentId: studentsTable.parentId })
        .from(studentsTable)
        .where(eq(studentsTable.branchId, user.branchId));
      const branchParentIds = new Set(
        branchStudents.map((s) => s.parentId).filter((pid): pid is number => pid != null),
      );

      rows = allRows.filter((r) => {
        if (r.studentId != null) {
          return r.studentBranchId === user.branchId;
        }
        return r.parentBranchId === user.branchId || branchParentIds.has(r.parentId);
      });
    }

    res.json(rows.map(formatRow));
  },
);

// ── POST /api/consultations ── (parent or admin creates)
router.post(
  "/consultations",
  requireAuth,
  requireAccess({ roles: ["parent", "admin"], permission: "consultations" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;

    const { studentId, type, parentNotes, scheduledDate } = req.body ?? {};
    if (!type || !["free", "paid"].includes(type)) {
      res.status(400).json({ error: "type must be 'free' or 'paid'" });
      return;
    }

    let resolvedParentId: number;
    let resolvedStudentId: number | null = null;

    if (user.role === "parent") {
      resolvedParentId = user.id;
      if (studentId != null && studentId !== "" && studentId !== "none") {
        const parsedStudentId = Number.parseInt(String(studentId), 10);
        if (!Number.isInteger(parsedStudentId) || parsedStudentId <= 0) {
          res.status(400).json({ error: "Invalid studentId" });
          return;
        }
        const student = await getAccessibleStudent(user, parsedStudentId);
        if (!student) {
          res.status(404).json({ error: "Student not found" });
          return;
        }
        resolvedStudentId = parsedStudentId;
      }
    } else {
      if (!isPrimaryAdmin(user) && user.branchId == null) {
        res.status(403).json({ error: "Forbidden" });
        return;
      }
      const parsedStudentId = Number.parseInt(String(studentId ?? ""), 10);
      if (!Number.isInteger(parsedStudentId) || parsedStudentId <= 0) {
        res.status(400).json({ error: "studentId is required" });
        return;
      }
      const student = await getAccessibleStudent(user, parsedStudentId);
      if (!student) {
        res.status(404).json({ error: "Student not found" });
        return;
      }
      if (!student.parentId) {
        res.status(400).json({ error: "Selected student has no linked parent" });
        return;
      }
      resolvedParentId = student.parentId;
      resolvedStudentId = parsedStudentId;
    }

    if (type === "free") {
      const existing = await db
        .select({ id: consultationsTable.id })
        .from(consultationsTable)
        .where(and(eq(consultationsTable.parentId, resolvedParentId), eq(consultationsTable.type, "free")));
      if (existing.length > 0) {
        res.status(409).json({ error: "You have already requested a free consultation." });
        return;
      }
    }

    const [created] = await db
      .insert(consultationsTable)
      .values({
        parentId: resolvedParentId,
        studentId: resolvedStudentId,
        type,
        status: "pending",
        parentNotes: parentNotes ?? null,
        scheduledDate: scheduledDate ?? null,
        initiatedBy: "parent",
      })
      .returning();

    res.status(201).json(formatRow({ ...created, parentName: null, parentEmail: null, studentName: null }));
  },
);

// ── POST /api/consultations/schedule ── (psychologist initiates session for a parent)
router.post(
  "/consultations/schedule",
  requireAuth,
  requireAccess({ roles: ["psychologist", "admin"], permission: "consultations" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    if (!isPrimaryAdmin(user) && user.branchId == null) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const { parentId, studentId, type, scheduledDate, adminDescription, price } = req.body ?? {};
    if (!scheduledDate) {
      res.status(400).json({ error: "scheduledDate is required" });
      return;
    }
    if (!type || !["free", "paid"].includes(type)) {
      res.status(400).json({ error: "type must be 'free' or 'paid'" });
      return;
    }

    let resolvedParentId: number;
    let resolvedStudentId: number | null = null;

    if (studentId != null && studentId !== "" && studentId !== "none") {
      const parsedStudentId = Number.parseInt(String(studentId), 10);
      if (!Number.isInteger(parsedStudentId) || parsedStudentId <= 0) {
        res.status(400).json({ error: "Invalid studentId" });
        return;
      }
      const student = await getAccessibleStudent(user, parsedStudentId);
      if (!student) {
        res.status(404).json({ error: "Student not found" });
        return;
      }
      if (!student.parentId) {
        res.status(400).json({ error: "Selected student has no linked parent" });
        return;
      }
      // Derive parent strictly from the accessible student
      resolvedParentId = student.parentId;
      resolvedStudentId = parsedStudentId;
    } else {
      const parsedParentId = Number.parseInt(String(parentId ?? ""), 10);
      if (!Number.isInteger(parsedParentId) || parsedParentId <= 0) {
        res.status(400).json({ error: "parentId or studentId is required" });
        return;
      }
      const allowed = await isParentAccessibleToStaff(user, parsedParentId);
      if (!allowed) {
        res.status(404).json({ error: "Parent not found" });
        return;
      }
      resolvedParentId = parsedParentId;
    }

    let resolvedPrice: number | null = null;
    if (price !== undefined && price !== null && price !== "") {
      const parsedPrice = Number(price);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        res.status(400).json({ error: "price must be a non-negative number" });
        return;
      }
      resolvedPrice = parsedPrice;
    }

    const [created] = await db
      .insert(consultationsTable)
      .values({
        parentId: resolvedParentId,
        studentId: resolvedStudentId,
        type,
        status: "approved",
        scheduledDate,
        adminDescription: adminDescription ?? null,
        price: resolvedPrice,
        initiatedBy: "psychologist",
        psychologistId: user.id,
        approvedAt: new Date(),
      })
      .returning();

    res.status(201).json(formatRow({ ...created, parentName: null, parentEmail: null, studentName: null }));
  },
);

// ── PUT /api/consultations/:id/approve ── (admin approves + sets price)
router.put(
  "/consultations/:id/approve",
  requireAuth,
  requireAccess({ roles: ["admin"], permission: "consultations" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const id = Number.parseInt(req.params.id as string, 10);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }

    const [existing] = await db.select().from(consultationsTable).where(eq(consultationsTable.id, id));
    if (!existing || !(await canAccessConsultation(user, existing))) {
      res.status(404).json({ error: "Consultation not found" });
      return;
    }

    const { price, adminDescription, scheduledDate } = req.body ?? {};
    const updateData: Record<string, unknown> = {
      status: "approved",
      approvedAt: new Date(),
      updatedAt: new Date(),
    };
    if (price !== undefined && price !== null && price !== "") {
      const parsedPrice = Number(price);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        res.status(400).json({ error: "price must be a non-negative number" });
        return;
      }
      updateData.price = parsedPrice;
    }
    if (adminDescription !== undefined) updateData.adminDescription = adminDescription;
    if (scheduledDate !== undefined) updateData.scheduledDate = scheduledDate;

    const [updated] = await db
      .update(consultationsTable)
      .set(updateData)
      .where(eq(consultationsTable.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: "Consultation not found" });
      return;
    }

    res.json(formatRow({ ...updated, parentName: null, parentEmail: null, studentName: null }));
  },
);

// ── PUT /api/consultations/:id/reject ── (admin rejects)
router.put(
  "/consultations/:id/reject",
  requireAuth,
  requireAccess({ roles: ["admin"], permission: "consultations" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const id = Number.parseInt(req.params.id as string, 10);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }

    const [existing] = await db.select().from(consultationsTable).where(eq(consultationsTable.id, id));
    if (!existing || !(await canAccessConsultation(user, existing))) {
      res.status(404).json({ error: "Consultation not found" });
      return;
    }

    const { adminDescription } = req.body ?? {};
    const [updated] = await db
      .update(consultationsTable)
      .set({ status: "rejected", updatedAt: new Date(), adminDescription: adminDescription ?? null })
      .where(eq(consultationsTable.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: "Consultation not found" });
      return;
    }

    res.json(formatRow({ ...updated, parentName: null, parentEmail: null, studentName: null }));
  },
);

// ── PUT /api/consultations/:id/complete ── (psychologist adds summary)
router.put(
  "/consultations/:id/complete",
  requireAuth,
  requireAccess({ roles: ["psychologist", "admin"], permission: "consultations" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const id = Number.parseInt(req.params.id as string, 10);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }

    const [existing] = await db.select().from(consultationsTable).where(eq(consultationsTable.id, id));
    if (!existing || !(await canAccessConsultation(user, existing))) {
      res.status(404).json({ error: "Consultation not found" });
      return;
    }

    const { psychologistSummary } = req.body ?? {};
    const [updated] = await db
      .update(consultationsTable)
      .set({
        status: "completed",
        completedAt: new Date(),
        updatedAt: new Date(),
        psychologistSummary: psychologistSummary ?? null,
      })
      .where(eq(consultationsTable.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: "Consultation not found" });
      return;
    }

    res.json(formatRow({ ...updated, parentName: null, parentEmail: null, studentName: null }));
  },
);

export default router;
