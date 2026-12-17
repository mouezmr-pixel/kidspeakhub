import { Router, type Request, type Response } from "express";
import { db, roundMoney, salariesTable, expensesTable, usersTable, paymentsTable, paymentTransactionsTable, studentsTable } from "@workspace/db";
import { eq, desc, and, gte, lte, lt, inArray, sql } from "drizzle-orm";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { isPrimaryAdmin } from "../lib/ownership";

const router = Router();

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

const requireMySalariesAccess = requireAccess({
  roles: STAFF_ROLES,
  permission: ["my_profile", "groups", "psychologist_earnings"],
});

const requireAdminSalariesAccess = requireAccess({
  roles: ["admin"],
  permission: ["salaries", "users"],
});

// GET /salaries/my — own salary history (staff only; parents denied)
router.get("/salaries/my", requireAuth, requireMySalariesAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;

  const rows = await db
    .select({
      id: salariesTable.id,
      employeeId: salariesTable.employeeId,
      amount: salariesTable.amount,
      period: salariesTable.period,
      note: salariesTable.note,
      paidAt: salariesTable.paidAt,
      profitSharePercent: salariesTable.profitSharePercent,
      createdAt: salariesTable.createdAt,
    })
    .from(salariesTable)
    .where(eq(salariesTable.employeeId, user.id))
    .orderBy(desc(salariesTable.paidAt));

  const totalEarned = rows.reduce((sum, r) => sum + parseFloat(String(r.amount ?? "0")), 0);
  const totalPaid = rows.filter(r => r.paidAt).reduce((sum, r) => sum + parseFloat(String(r.amount ?? "0")), 0);
  const balance = totalEarned - totalPaid;

  res.json({
    salaries: rows,
    summary: { totalEarned, totalPaid, balance },
  });
});

// GET /salaries/admin-summary — admin's base salary + profit share summary
router.get("/salaries/admin-summary", requireAuth, requireAdminSalariesAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;

  if (!isPrimaryAdmin(user) && user.branchId == null) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const startDate = `${monthPrefix}-01`;
  const daysInMonth = new Date(Date.UTC(now.getFullYear(), now.getMonth() + 1, 0)).getUTCDate();
  const endDate = `${monthPrefix}-${String(daysInMonth).padStart(2, "0")}`;

  const [latestSalary] = await db
    .select({
      amount: salariesTable.amount,
      profitSharePercent: salariesTable.profitSharePercent,
      period: salariesTable.period,
      paidAt: salariesTable.paidAt,
    })
    .from(salariesTable)
    .where(eq(salariesTable.employeeId, user.id))
    .orderBy(desc(salariesTable.paidAt))
    .limit(1);

  let branchStudentIds: number[] | null = null;
  if (!isPrimaryAdmin(user)) {
    const branchStudents = await db
      .select({ id: studentsTable.id })
      .from(studentsTable)
      .where(eq(studentsTable.branchId, user.branchId!));
    branchStudentIds = branchStudents.map((s) => s.id);
  }

  let totalRevenue = 0;
  if (branchStudentIds === null || branchStudentIds.length > 0) {
    const studentCond = branchStudentIds !== null ? inArray(paymentsTable.studentId, branchStudentIds) : undefined;
    const [[txRev], [legacyRev]] = await Promise.all([
      db
        .select({
          total: sql<number>`CAST(COALESCE(SUM(CAST(${paymentTransactionsTable.amount} AS REAL)), 0) AS REAL)`,
        })
        .from(paymentTransactionsTable)
        .innerJoin(paymentsTable, eq(paymentTransactionsTable.paymentId, paymentsTable.id))
        .where(
          studentCond
            ? and(
                studentCond,
                gte(paymentTransactionsTable.transactionDate, startDate),
                lte(paymentTransactionsTable.transactionDate, endDate),
              )
            : and(
                gte(paymentTransactionsTable.transactionDate, startDate),
                lte(paymentTransactionsTable.transactionDate, endDate),
              ),
        ),
      db
        .select({
          total: sql<number>`CAST(COALESCE(SUM(CAST(${paymentsTable.amountPaid} AS REAL)), 0) AS REAL)`,
        })
        .from(paymentsTable)
        .where(
          studentCond
            ? and(
                studentCond,
                gte(paymentsTable.paidAt, monthStart),
                lt(paymentsTable.paidAt, nextMonthStart),
                sql`NOT EXISTS (SELECT 1 FROM payment_transactions pt WHERE pt.payment_id = ${paymentsTable.id})`,
              )
            : and(
                gte(paymentsTable.paidAt, monthStart),
                lt(paymentsTable.paidAt, nextMonthStart),
                sql`NOT EXISTS (SELECT 1 FROM payment_transactions pt WHERE pt.payment_id = ${paymentsTable.id})`,
              ),
        ),
    ]);
    totalRevenue = roundMoney(roundMoney(txRev?.total ?? 0) + roundMoney(legacyRev?.total ?? 0));
  }

  const [expenseRow] = await db
    .select({
      total: sql<number>`CAST(COALESCE(SUM(${expensesTable.amount}), 0) AS REAL)`,
    })
    .from(expensesTable)
    .where(
      isPrimaryAdmin(user)
        ? sql`${expensesTable.expenseDate} LIKE ${monthPrefix + "%"}`
        : and(eq(expensesTable.branchId, user.branchId!), sql`${expensesTable.expenseDate} LIKE ${monthPrefix + "%"}`),
    );

  const totalExpenses = roundMoney(expenseRow?.total ?? 0);
  const netRevenue = roundMoney(totalRevenue - totalExpenses);

  const baseSalary = roundMoney(latestSalary?.amount ?? 0);
  const profitSharePercent = latestSalary?.profitSharePercent ?? null;
  const profitShareAmount = profitSharePercent != null ? roundMoney((profitSharePercent / 100) * netRevenue) : null;
  const totalEarnings = roundMoney(baseSalary + (profitShareAmount ?? 0));

  res.json({
    baseSalary,
    profitSharePercent,
    profitShareAmount,
    netRevenue,
    totalEarnings,
    period: latestSalary?.period ?? null,
    paidAt: latestSalary?.paidAt ?? null,
  });
});

// GET /salaries — list all (admin only; branch-scoped for non-primary admin)
router.get("/salaries", requireAuth, requireAdminSalariesAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;

  if (!isPrimaryAdmin(user) && user.branchId == null) {
    res.json([]);
    return;
  }

  const baseQuery = db
    .select({
      id: salariesTable.id,
      employeeId: salariesTable.employeeId,
      amount: salariesTable.amount,
      period: salariesTable.period,
      note: salariesTable.note,
      paidAt: salariesTable.paidAt,
      profitSharePercent: salariesTable.profitSharePercent,
      createdAt: salariesTable.createdAt,
      employeeName: usersTable.name,
      employeeRole: usersTable.role,
      employeeBranchId: usersTable.branchId,
    })
    .from(salariesTable)
    .leftJoin(usersTable, eq(salariesTable.employeeId, usersTable.id));

  const rows = isPrimaryAdmin(user)
    ? await baseQuery.orderBy(desc(salariesTable.paidAt))
    : await baseQuery.where(eq(usersTable.branchId, user.branchId!)).orderBy(desc(salariesTable.paidAt));

  res.json(rows);
});

// GET /salaries/employee/:id — salary history for a specific employee (admin only, branch-scoped)
router.get("/salaries/employee/:id", requireAuth, requireAdminSalariesAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  if (!isPrimaryAdmin(user) && user.branchId == null) {
    res.status(404).json({ error: "Employee not found" });
    return;
  }

  const empId = Number.parseInt(req.params.id as string, 10);
  if (!Number.isInteger(empId) || empId <= 0) {
    res.status(400).json({ error: "Invalid employee id" });
    return;
  }

  const [employee] = await db
    .select({ id: usersTable.id, branchId: usersTable.branchId })
    .from(usersTable)
    .where(eq(usersTable.id, empId));

  if (!employee || (!isPrimaryAdmin(user) && employee.branchId !== user.branchId)) {
    res.status(404).json({ error: "Employee not found" });
    return;
  }

  const rows = await db
    .select()
    .from(salariesTable)
    .where(eq(salariesTable.employeeId, empId))
    .orderBy(desc(salariesTable.paidAt));

  res.json(rows);
});

// POST /salaries — add salary payment (admin only, branch-scoped for non-primary admin)
router.post("/salaries", requireAuth, requireAdminSalariesAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  if (!isPrimaryAdmin(user) && user.branchId == null) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const { employeeId, amount, period, note, paidAt, profitSharePercent } = (req.body ?? {}) as {
    employeeId?: unknown;
    amount?: unknown;
    period?: unknown;
    note?: unknown;
    paidAt?: unknown;
    profitSharePercent?: unknown;
  };

  const parsedEmpId = Number.parseInt(String(employeeId ?? ""), 10);
  const parsedAmount = Number(amount);
  if (!Number.isInteger(parsedEmpId) || parsedEmpId <= 0 || !Number.isFinite(parsedAmount) || parsedAmount <= 0 || typeof period !== "string" || !period.trim() || typeof paidAt !== "string" || !paidAt.trim()) {
    res.status(400).json({ error: "employeeId, positive amount, period and paidAt are required" });
    return;
  }

  const [employee] = await db
    .select({ id: usersTable.id, name: usersTable.name, branchId: usersTable.branchId })
    .from(usersTable)
    .where(eq(usersTable.id, parsedEmpId));

  if (!employee || (!isPrimaryAdmin(user) && employee.branchId !== user.branchId)) {
    res.status(404).json({ error: "Employee not found" });
    return;
  }

  const parsedProfitShare =
    profitSharePercent !== undefined && profitSharePercent !== null && String(profitSharePercent).trim() !== ""
      ? Number(profitSharePercent)
      : null;
  if (parsedProfitShare !== null && (!Number.isFinite(parsedProfitShare) || parsedProfitShare < 0 || parsedProfitShare > 100)) {
    res.status(400).json({ error: "profitSharePercent must be between 0 and 100" });
    return;
  }

  const salary = await db.transaction(async (tx) => {
    const [newSalary] = await tx
      .insert(salariesTable)
      .values({
        employeeId: parsedEmpId,
        amount: parsedAmount,
        period: period.trim(),
        note: typeof note === "string" && note.trim() ? note.trim() : null,
        paidAt: paidAt.trim(),
        profitSharePercent: parsedProfitShare,
      })
      .returning();

    await tx.insert(expensesTable).values({
      category: "salaries",
      description: `راتب ${employee.name} — ${period.trim()}`,
      amount: parsedAmount,
      expenseDate: paidAt.trim(),
      notes: typeof note === "string" && note.trim() ? note.trim() : null,
      branchId: employee.branchId ?? null,
      salaryId: newSalary.id,
    });

    return newSalary;
  });

  res.status(201).json(salary);
});

// DELETE /salaries/:id — remove salary entry (admin only, branch-scoped)
router.delete("/salaries/:id", requireAuth, requireAdminSalariesAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  if (!isPrimaryAdmin(user) && user.branchId == null) {
    res.status(404).json({ error: "Salary not found" });
    return;
  }

  const id = Number.parseInt(req.params.id as string, 10);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const [existing] = await db
    .select({ id: salariesTable.id, employeeBranchId: usersTable.branchId })
    .from(salariesTable)
    .leftJoin(usersTable, eq(salariesTable.employeeId, usersTable.id))
    .where(eq(salariesTable.id, id));

  if (!existing || (!isPrimaryAdmin(user) && existing.employeeBranchId !== user.branchId)) {
    res.status(404).json({ error: "Salary not found" });
    return;
  }

  const result = await db.delete(salariesTable).where(eq(salariesTable.id, id)).returning({ id: salariesTable.id });
  if (result.length === 0) {
    res.status(404).json({ error: "Salary not found" });
    return;
  }

  res.json({ success: true });
});

export default router;
