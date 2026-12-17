import { Router, type IRouter, type Request, type Response } from "express";
import { eq, and, gte, lte } from "drizzle-orm";
import { db, expensesTable } from "@workspace/db";
import { CreateExpenseBody, ListExpensesQueryParams, UpdateExpenseParams, DeleteExpenseParams } from "@workspace/api-zod";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { isPrimaryAdmin, resolveBranchIdForWrite } from "../lib/ownership";

const router: IRouter = Router();
const requireExpenseAccess = requireAccess({
  roles: ["admin", "accountant", "branch_manager"],
  permission: ["payments", "revenue"],
});

router.get("/expenses", requireAuth, requireExpenseAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const params = ListExpensesQueryParams.safeParse(req.query);

  if (!isPrimaryAdmin(user) && !user.branchId) {
    res.json([]);
    return;
  }

  let expenses = await db.select().from(expensesTable).orderBy(expensesTable.expenseDate);

  if (params.success) {
    if (params.data.month) {
      const [year, month] = params.data.month.split("-").map(Number);
      const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
      const endDate = `${year}-${String(month).padStart(2, "0")}-31`;
      expenses = await db.select().from(expensesTable)
        .where(and(gte(expensesTable.expenseDate, startDate), lte(expensesTable.expenseDate, endDate)))
        .orderBy(expensesTable.expenseDate);
    }
    if (params.data.category) {
      expenses = expenses.filter(e => e.category === params.data.category);
    }
  }

  // Branch filter: all non-primary-admin staff are strictly scoped
  if (!isPrimaryAdmin(user)) {
    expenses = expenses.filter(e => e.branchId === user.branchId);
  } else {
    const branchIdParam = (req.query.branchId as string);
    if (branchIdParam) {
      const bid = parseInt(branchIdParam as string);
      if (!isNaN(bid)) {
        expenses = expenses.filter(e => e.branchId === bid);
      }
    }
  }

  res.json(expenses.map(e => ({
    ...e,
    amount: e.amount,
    createdAt: e.createdAt.toISOString(),
  })));
});

router.post("/expenses", requireAuth, requireExpenseAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  if (!isPrimaryAdmin(user) && !user.branchId) {
    res.status(403).json({ error: "Branch assignment required" });
    return;
  }

  const parsed = CreateExpenseBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (!Number.isFinite(parsed.data.amount) || parsed.data.amount <= 0) {
    res.status(400).json({ error: "Expense amount must be a positive number" });
    return;
  }
  if (!parsed.data.description.trim()) {
    res.status(400).json({ error: "Expense description is required" });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const branchId = await resolveBranchIdForWrite(
    user,
    body.branchId ? parseInt(body.branchId as string) : null,
  );

  const [expense] = await db.insert(expensesTable).values({
    category: parsed.data.category,
    description: parsed.data.description.trim(),
    amount: parsed.data.amount,
    expenseDate: parsed.data.expenseDate instanceof Date ? parsed.data.expenseDate.toISOString().split("T")[0] : String(parsed.data.expenseDate),
    notes: parsed.data.notes ?? null,
    branchId,
  }).returning();

  if (!expense) {
    res.status(500).json({ error: "Failed to create expense" });
    return;
  }

  res.status(201).json({ ...expense, amount: expense.amount, createdAt: expense.createdAt.toISOString() });
});

router.put("/expenses/:id", requireAuth, requireExpenseAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const params = UpdateExpenseParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = CreateExpenseBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (!Number.isFinite(parsed.data.amount) || parsed.data.amount <= 0) {
    res.status(400).json({ error: "Expense amount must be a positive number" });
    return;
  }
  if (!parsed.data.description.trim()) {
    res.status(400).json({ error: "Expense description is required" });
    return;
  }

  const [existing] = await db.select().from(expensesTable).where(eq(expensesTable.id, params.data.id));
  if (!existing) {
    res.status(404).json({ error: "Expense not found" });
    return;
  }

  if (!isPrimaryAdmin(user)) {
    if (!user.branchId || existing.branchId !== user.branchId) {
      res.status(404).json({ error: "Expense not found" });
      return;
    }
  }

  if (existing.salaryId !== null || existing.staffPaymentRequestId !== null) {
    res.status(409).json({
      error: "لا يمكن تعديل أو حذف مصروف مرتبط براتب أو طلب دفع نظامي يدوياً / System-linked salary or payment request expenses cannot be modified manually",
    });
    return;
  }

  const [expense] = await db.update(expensesTable).set({
    category: parsed.data.category,
    description: parsed.data.description.trim(),
    amount: parsed.data.amount,
    expenseDate: parsed.data.expenseDate instanceof Date ? parsed.data.expenseDate.toISOString().split("T")[0] : String(parsed.data.expenseDate),
    notes: parsed.data.notes ?? null,
  }).where(eq(expensesTable.id, params.data.id)).returning();

  if (!expense) {
    res.status(404).json({ error: "Expense not found" });
    return;
  }

  res.json({ ...expense, amount: expense.amount, createdAt: expense.createdAt.toISOString() });
});

router.delete("/expenses/:id", requireAuth, requireExpenseAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const params = DeleteExpenseParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [existing] = await db.select().from(expensesTable).where(eq(expensesTable.id, params.data.id));
  if (!existing) {
    res.status(404).json({ error: "Expense not found" });
    return;
  }

  if (!isPrimaryAdmin(user)) {
    if (!user.branchId || existing.branchId !== user.branchId) {
      res.status(404).json({ error: "Expense not found" });
      return;
    }
  }

  if (existing.salaryId !== null || existing.staffPaymentRequestId !== null) {
    res.status(409).json({
      error: "لا يمكن تعديل أو حذف مصروف مرتبط براتب أو طلب دفع نظامي يدوياً / System-linked salary or payment request expenses cannot be modified manually",
    });
    return;
  }

  await db.delete(expensesTable).where(eq(expensesTable.id, params.data.id));
  res.json({ message: "Expense deleted successfully" });
});

export default router;
