import { Router, type IRouter, type Request, type Response } from "express";
import { eq, and, desc, ne } from "drizzle-orm";
import {
  db,
  roundMoney,
  usersTable,
  classSessionsTable,
  adhocSessionsTable,
  supportSessionsTable,
  staffPaymentRequestsTable,
  salariesTable,
  expensesTable,
} from "@workspace/db";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { isPrimaryAdmin } from "../lib/ownership";

const router: IRouter = Router();

const STAFF_ROLES = [
  "admin",
  "branch_manager",
  "teacher",
  "psychologist",
  "accountant",
  "receptionist",
  "marketer",
  "designer",
  "photographer",
];

const requireMyEarningsAccess = requireAccess({
  roles: STAFF_ROLES,
  permission: ["groups", "psychologist_earnings", "my_profile"],
});

const requireAdminEarningsAccess = requireAccess({
  roles: ["admin"],
  permission: ["salaries", "users"],
});

// GET /earnings/my — staff sees strictly own financials (parents denied)
router.get("/earnings/my", requireAuth, requireMyEarningsAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  await sendStaffEarnings(req, res, user.id);
});

// GET /earnings/teachers/:id — admin sees a staff member's financials (branch-scoped)
router.get(
  "/earnings/teachers/:id",
  requireAuth,
  requireAdminEarningsAccess,
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    if (!isPrimaryAdmin(user) && user.branchId == null) {
      res.status(404).json({ error: "Staff member not found" });
      return;
    }

    const teacherId = Number.parseInt(req.params.id as string, 10);
    if (!Number.isInteger(teacherId) || teacherId <= 0) {
      res.status(400).json({ error: "Invalid teacher ID" });
      return;
    }

    if (!isPrimaryAdmin(user)) {
      const [staff] = await db
        .select({ branchId: usersTable.branchId })
        .from(usersTable)
        .where(eq(usersTable.id, teacherId));
      if (!staff || staff.branchId !== user.branchId) {
        res.status(404).json({ error: "Staff member not found" });
        return;
      }
    }

    await sendStaffEarnings(req, res, teacherId);
  },
);

async function sendStaffEarnings(_req: Request, res: Response, staffId: number): Promise<void> {
  const [staff] = await db
    .select({
      id: usersTable.id,
      name: usersTable.name,
      email: usersTable.email,
      role: usersTable.role,
      paymentType: usersTable.paymentType,
      payPerSession: usersTable.payPerSession,
      monthlySalary: usersTable.monthlySalary,
      createdAt: usersTable.createdAt,
    })
    .from(usersTable)
    .where(eq(usersTable.id, staffId));

  if (!staff) {
    res.status(404).json({ error: "Staff member not found" });
    return;
  }

  const regularSessions = await db
    .select({
      id: classSessionsTable.id,
      sessionDate: classSessionsTable.sessionDate,
      groupId: classSessionsTable.groupId,
      sessionKind: classSessionsTable.sessionKind,
    })
    .from(classSessionsTable)
    .where(
      and(
        eq(classSessionsTable.teacherId, staffId),
        ne(classSessionsTable.status as any, "planned"),
      ),
    )
    .orderBy(desc(classSessionsTable.sessionDate));

  const interventionSessions =
    staff.role === "psychologist"
      ? await db
          .select({
            id: classSessionsTable.id,
            sessionDate: classSessionsTable.sessionDate,
            groupId: classSessionsTable.groupId,
            sessionKind: classSessionsTable.sessionKind,
          })
          .from(classSessionsTable)
          .where(
            and(
              eq(classSessionsTable.psychologistId, staffId),
              ne(classSessionsTable.status as any, "planned"),
            ),
          )
          .orderBy(desc(classSessionsTable.sessionDate))
      : [];

  const adhocSessions =
    staff.role === "psychologist"
      ? await db
          .select({
            id: adhocSessionsTable.id,
            sessionDate: adhocSessionsTable.sessionDate,
          })
          .from(adhocSessionsTable)
          .where(eq(adhocSessionsTable.psychologistId, staffId))
          .orderBy(desc(adhocSessionsTable.sessionDate))
      : [];

  const groupSupportSessions =
    staff.role === "psychologist"
      ? await db
          .select({
            id: supportSessionsTable.id,
            sessionDate: supportSessionsTable.sessionDate,
            groupId: supportSessionsTable.groupId,
            topic: supportSessionsTable.topic,
          })
          .from(supportSessionsTable)
          .where(
            and(
              eq(supportSessionsTable.psychologistId, staffId),
              eq(supportSessionsTable.status, "completed"),
            ),
          )
          .orderBy(desc(supportSessionsTable.sessionDate))
      : [];

  const allSessions = [
    ...regularSessions.map((s) => ({ ...s, kind: s.sessionKind ?? "regular" })),
    ...interventionSessions.map((s) => ({ ...s, kind: "intervention" })),
    ...adhocSessions.map((s) => ({
      id: s.id,
      sessionDate: s.sessionDate,
      groupId: null as number | null,
      kind: "adhoc",
    })),
    ...groupSupportSessions.map((s) => ({
      id: s.id,
      sessionDate: s.sessionDate,
      groupId: s.groupId,
      kind: "group_support",
    })),
  ];

  const sessionCount = allSessions.length;

  const payPerSession = roundMoney(staff.payPerSession ?? 0);
  const monthlySalary = roundMoney(staff.monthlySalary ?? 0);

  let totalEarned = 0;
  let earnedMode: "per_session" | "monthly" | "unset" = "unset";

  if (staff.paymentType === "per_session") {
    totalEarned = roundMoney(sessionCount * payPerSession);
    earnedMode = "per_session";
  } else if (staff.paymentType === "monthly") {
    totalEarned = roundMoney(monthlySalary);
    earnedMode = "monthly";
  }

  const salaryRows = await db
    .select({
      id: salariesTable.id,
      amount: salariesTable.amount,
      period: salariesTable.period,
      note: salariesTable.note,
      paidAt: salariesTable.paidAt,
      createdAt: salariesTable.createdAt,
    })
    .from(salariesTable)
    .where(eq(salariesTable.employeeId, staffId))
    .orderBy(desc(salariesTable.paidAt));

  const totalPaid = roundMoney(salaryRows.reduce((sum, s) => sum + roundMoney(s.amount), 0));

  const pendingRequests = await db
    .select({
      type: staffPaymentRequestsTable.type,
      amount: staffPaymentRequestsTable.amount,
    })
    .from(staffPaymentRequestsTable)
    .where(
      and(
        eq(staffPaymentRequestsTable.staffId, staffId),
        eq(staffPaymentRequestsTable.status, "pending"),
      ),
    );

  const totalPending = roundMoney(
    pendingRequests
      .filter((r) => r.type === "payment_request")
      .reduce((sum, r) => sum + roundMoney(r.amount), 0),
  );
  const totalPendingExpenses = roundMoney(
    pendingRequests
      .filter((r) => r.type === "bonus_expense")
      .reduce((sum, r) => sum + roundMoney(r.amount), 0),
  );

  const linkedSalaryIds = new Set(
    (
      await db
        .select({ linkedPaymentId: staffPaymentRequestsTable.linkedPaymentId })
        .from(staffPaymentRequestsTable)
        .where(eq(staffPaymentRequestsTable.staffId, staffId))
    )
      .map((r) => r.linkedPaymentId)
      .filter((x): x is number => x !== null),
  );

  const payments = salaryRows.map((s) => ({
    id: s.id,
    amount: s.amount,
    period: s.period,
    note: s.note,
    status: "paid" as const,
    paidAt: s.paidAt ?? null,
    createdAt: s.createdAt.toISOString(),
    fromRequest: linkedSalaryIds.has(s.id),
  }));

  res.json({
    teacher: {
      id: staff.id,
      name: staff.name,
      email: staff.email,
      role: staff.role,
      paymentType: staff.paymentType,
      payPerSession,
      monthlySalary,
    },
    sessionCount,
    regularSessionCount: regularSessions.length,
    interventionSessionCount: interventionSessions.length,
    adhocSessionCount: adhocSessions.length,
    groupSupportSessionCount: groupSupportSessions.length,
    earnedMode,
    totalEarned,
    totalPaid,
    totalPending,
    totalPendingExpenses,
    balance: roundMoney(totalEarned - totalPaid),
    payments,
    sessions: allSessions.slice(0, 30),
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// LEGACY /teacher-payments ENDPOINTS
// ─────────────────────────────────────────────────────────────────────────────

// GET /teacher-payments — list (admin, branch-scoped for non-primary admin)
router.get(
  "/teacher-payments",
  requireAuth,
  requireAdminEarningsAccess,
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    if (!isPrimaryAdmin(user) && user.branchId == null) {
      res.json([]);
      return;
    }

    const teacherIdParam = req.query.teacherId
      ? Number.parseInt(String(req.query.teacherId), 10)
      : null;

    if (req.query.teacherId !== undefined && (!teacherIdParam || !Number.isInteger(teacherIdParam) || teacherIdParam <= 0)) {
      res.status(400).json({ error: "Invalid teacherId" });
      return;
    }

    const baseQuery = db
      .select({
        id: salariesTable.id,
        teacherId: salariesTable.employeeId,
        amount: salariesTable.amount,
        period: salariesTable.period,
        note: salariesTable.note,
        paidAt: salariesTable.paidAt,
        createdAt: salariesTable.createdAt,
        employeeBranchId: usersTable.branchId,
      })
      .from(salariesTable)
      .innerJoin(usersTable, eq(salariesTable.employeeId, usersTable.id));

    let whereCond: any = undefined;
    if (!isPrimaryAdmin(user) && teacherIdParam) {
      whereCond = and(eq(salariesTable.employeeId, teacherIdParam), eq(usersTable.branchId, user.branchId!));
    } else if (!isPrimaryAdmin(user)) {
      whereCond = eq(usersTable.branchId, user.branchId!);
    } else if (teacherIdParam) {
      whereCond = eq(salariesTable.employeeId, teacherIdParam);
    }

    const rows = whereCond
      ? await baseQuery.where(whereCond).orderBy(desc(salariesTable.createdAt))
      : await baseQuery.orderBy(desc(salariesTable.createdAt));

    res.json(
      rows.map(({ employeeBranchId: _b, ...p }) => ({
        ...p,
        status: "paid" as const,
        createdAt: p.createdAt.toISOString(),
        paidAt: p.paidAt ?? null,
      })),
    );
  },
);

// POST /teacher-payments — admin creates a payment (writes to salaries + expenses)
router.post(
  "/teacher-payments",
  requireAuth,
  requireAdminEarningsAccess,
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    if (!isPrimaryAdmin(user) && user.branchId == null) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const { teacherId, amount, period, note } = (req.body ?? {}) as {
      teacherId?: unknown;
      amount?: unknown;
      period?: unknown;
      note?: unknown;
    };
    const parsedTeacherId = Number.parseInt(String(teacherId ?? ""), 10);
    const parsedAmount = Number(amount);
    if (!Number.isInteger(parsedTeacherId) || parsedTeacherId <= 0 || !Number.isFinite(parsedAmount) || parsedAmount <= 0 || typeof period !== "string" || !period.trim()) {
      res.status(400).json({ error: "teacherId, positive amount, and period are required" });
      return;
    }

    const [employee] = await db
      .select({ name: usersTable.name, branchId: usersTable.branchId })
      .from(usersTable)
      .where(eq(usersTable.id, parsedTeacherId));

    if (!employee || (!isPrimaryAdmin(user) && employee.branchId !== user.branchId)) {
      res.status(404).json({ error: "Employee not found" });
      return;
    }

    const paidAtIso = new Date().toISOString().split("T")[0];

    const salary = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(salariesTable)
        .values({
          employeeId: parsedTeacherId,
          amount: parsedAmount,
          period: period.trim(),
          note: typeof note === "string" && note.trim() ? note.trim() : null,
          paidAt: paidAtIso,
          profitSharePercent: null,
        })
        .returning();

      await tx.insert(expensesTable).values({
        category: "salaries",
        description: `راتب ${employee.name} — ${period.trim()}`,
        amount: parsedAmount,
        expenseDate: paidAtIso,
        notes: typeof note === "string" && note.trim() ? note.trim() : null,
        branchId: employee.branchId ?? null,
        salaryId: created.id,
      });

      return created;
    });

    res.status(201).json({
      id: salary.id,
      teacherId: salary.employeeId,
      amount: salary.amount,
      period: salary.period,
      note: salary.note,
      status: "paid" as const,
      paidAt: salary.paidAt,
      createdAt: salary.createdAt.toISOString(),
    });
  },
);

// PUT /teacher-payments/:id/mark-paid — no-op (salaries are paid by definition)
router.put(
  "/teacher-payments/:id/mark-paid",
  requireAuth,
  requireAdminEarningsAccess,
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    if (!isPrimaryAdmin(user) && user.branchId == null) {
      res.status(404).json({ error: "Payment not found" });
      return;
    }

    const id = Number.parseInt(req.params.id as string, 10);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }

    const [salary] = await db
      .select()
      .from(salariesTable)
      .where(eq(salariesTable.id, id));
    if (!salary) {
      res.status(404).json({ error: "Payment not found" });
      return;
    }

    if (!isPrimaryAdmin(user)) {
      const [emp] = await db
        .select({ branchId: usersTable.branchId })
        .from(usersTable)
        .where(eq(usersTable.id, salary.employeeId));
      if (!emp || emp.branchId !== user.branchId) {
        res.status(404).json({ error: "Payment not found" });
        return;
      }
    }

    res.json({
      id: salary.id,
      teacherId: salary.employeeId,
      amount: salary.amount,
      period: salary.period,
      note: salary.note,
      status: "paid" as const,
      paidAt: salary.paidAt,
      createdAt: salary.createdAt.toISOString(),
    });
  },
);

// PUT /teacher-payments/:id — admin edits a payment
router.put(
  "/teacher-payments/:id",
  requireAuth,
  requireAdminEarningsAccess,
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    if (!isPrimaryAdmin(user) && user.branchId == null) {
      res.status(404).json({ error: "Payment not found" });
      return;
    }

    const id = Number.parseInt(req.params.id as string, 10);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }

    const [existing] = await db.select().from(salariesTable).where(eq(salariesTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "Payment not found" });
      return;
    }

    if (!isPrimaryAdmin(user)) {
      const [emp] = await db
        .select({ branchId: usersTable.branchId })
        .from(usersTable)
        .where(eq(usersTable.id, existing.employeeId));
      if (!emp || emp.branchId !== user.branchId) {
        res.status(404).json({ error: "Payment not found" });
        return;
      }
    }

    const { amount, period, note } = (req.body ?? {}) as { amount?: unknown; period?: unknown; note?: unknown };

    const updateSalary: Record<string, unknown> = {};
    if (amount !== undefined) {
      const parsedAmount = Number(amount);
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        res.status(400).json({ error: "Invalid amount" });
        return;
      }
      updateSalary.amount = parsedAmount;
    }
    if (period !== undefined) updateSalary.period = String(period).trim();
    if (note !== undefined) updateSalary.note = note ? String(note).trim() : null;

    if (Object.keys(updateSalary).length === 0) {
      res.status(400).json({ error: "No fields to update" });
      return;
    }

    const [salary] = await db
      .update(salariesTable)
      .set(updateSalary)
      .where(eq(salariesTable.id, id))
      .returning();

    if (!salary) {
      res.status(404).json({ error: "Payment not found" });
      return;
    }

    const updateExpense: Record<string, unknown> = {};
    if (updateSalary.amount !== undefined) updateExpense.amount = updateSalary.amount;
    if (note !== undefined) updateExpense.notes = updateSalary.note;
    if (Object.keys(updateExpense).length > 0) {
      await db
        .update(expensesTable)
        .set(updateExpense)
        .where(eq(expensesTable.salaryId, id));
    }

    res.json({
      id: salary.id,
      teacherId: salary.employeeId,
      amount: salary.amount,
      period: salary.period,
      note: salary.note,
      status: "paid" as const,
      paidAt: salary.paidAt,
      createdAt: salary.createdAt.toISOString(),
    });
  },
);

export default router;
