import { Router, type IRouter, type Request, type Response } from "express";
import { eq, and, gte, lte } from "drizzle-orm";
import { db, expenseTemplatesTable, expensesTable } from "@workspace/db";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { isPrimaryAdmin, resolveBranchIdForWrite } from "../lib/ownership";

const router: IRouter = Router();
const requireExpenseTemplateAccess = requireAccess({
  roles: ["admin", "accountant", "branch_manager"],
  permission: ["payments", "revenue"],
});

// GET /api/expense-templates
router.get("/expense-templates", requireAuth, requireExpenseTemplateAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  if (!isPrimaryAdmin(user) && !user.branchId) {
    res.json([]);
    return;
  }

  let templates = await db.select().from(expenseTemplatesTable).orderBy(expenseTemplatesTable.createdAt);
  if (!isPrimaryAdmin(user)) {
    templates = templates.filter(t => t.branchId === user.branchId);
  }
  res.json(templates.map(t => ({ ...t, defaultAmount: parseFloat(String(t.defaultAmount)) })));
});

// POST /api/expense-templates
router.post("/expense-templates", requireAuth, requireExpenseTemplateAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  if (!isPrimaryAdmin(user) && !user.branchId) {
    res.status(403).json({ error: "Branch assignment required" });
    return;
  }

  const { name, category, defaultAmount, branchId } = req.body;
  const parsedAmount = Number(defaultAmount);
  if (!name || typeof name !== "string" || !name.trim() || !category || defaultAmount == null || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    res.status(400).json({ error: "Valid name, category, and positive defaultAmount are required" });
    return;
  }

  const resolvedBranchId = await resolveBranchIdForWrite(
    user,
    branchId ? parseInt(branchId) : null,
  );

  const [template] = await db.insert(expenseTemplatesTable).values({
    name: name.trim(),
    category,
    defaultAmount: Math.round((parsedAmount + Number.EPSILON) * 100) / 100,
    branchId: resolvedBranchId,
    isActive: true,
  }).returning();
  if (!template) { res.status(500).json({ error: "Failed to create template" }); return; }
  res.status(201).json({ ...template, defaultAmount: parseFloat(String(template.defaultAmount)) });
});

// POST /api/expense-templates/generate  ← defined before /:id to avoid route conflict
router.post("/expense-templates/generate", requireAuth, requireExpenseTemplateAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  if (!isPrimaryAdmin(user) && !user.branchId) {
    res.status(403).json({ error: "Branch assignment required" });
    return;
  }

  const { month, amounts } = req.body;
  if (!month || !/^\d{4}-\d{2}$/.test(String(month)) || !Array.isArray(amounts) || amounts.length === 0) {
    res.status(400).json({ error: "Valid month (YYYY-MM) and amounts[] are required" });
    return;
  }
  const [yearNum, monNum] = String(month).split("-").map(Number);
  if (monNum < 1 || monNum > 12) {
    res.status(400).json({ error: "Invalid month number" });
    return;
  }
  const monPadded = String(monNum).padStart(2, "0");
  const lastDay = new Date(Date.UTC(yearNum, monNum, 0)).getUTCDate();
  const startDate = `${yearNum}-${monPadded}-01`;
  const endDate   = `${yearNum}-${monPadded}-${String(lastDay).padStart(2, "0")}`;

  for (const item of amounts) {
    const amt = Number(item?.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      res.status(400).json({ error: "All generated expense amounts must be positive" });
      return;
    }
  }

  const skipped: number[] = [];
  const created: unknown[] = [];

  for (const { templateId, amount } of amounts) {
    const [tmpl] = await db.select().from(expenseTemplatesTable).where(eq(expenseTemplatesTable.id, templateId));
    if (!tmpl) { skipped.push(templateId); continue; }

    if (!isPrimaryAdmin(user)) {
      if (!user.branchId || tmpl.branchId !== user.branchId) {
        skipped.push(templateId);
        continue;
      }
    }

    const existing = await db.select({ id: expensesTable.id })
      .from(expensesTable)
      .where(and(
        eq(expensesTable.templateId, templateId),
        gte(expensesTable.expenseDate, startDate),
        lte(expensesTable.expenseDate, endDate),
      ));
    if (existing.length > 0) { skipped.push(templateId); continue; }

    const [expense] = await db.insert(expensesTable).values({
      templateId,
      description: tmpl.name,
      category:    tmpl.category,
      amount,
      expenseDate: startDate,
      branchId:    tmpl.branchId ?? null,
      notes:       null,
    }).returning();
    if (expense) created.push({ ...expense, amount: parseFloat(String(expense.amount)) });
  }

  res.json({ created, skipped });
});

// PUT /api/expense-templates/:id
router.put("/expense-templates/:id", requireAuth, requireExpenseTemplateAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const id = parseInt((req.params.id as string));
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [existing] = await db.select().from(expenseTemplatesTable).where(eq(expenseTemplatesTable.id, id));
  if (!existing) { res.status(404).json({ error: "Template not found" }); return; }

  if (!isPrimaryAdmin(user)) {
    if (!user.branchId || existing.branchId !== user.branchId) {
      res.status(404).json({ error: "Template not found" });
      return;
    }
  }

  const updates: Record<string, unknown> = {};
  const { name, category, defaultAmount, isActive } = req.body;
  if (name != null) {
    if (typeof name !== "string" || !name.trim()) {
      res.status(400).json({ error: "Template name cannot be blank" }); return;
    }
    updates.name = name.trim();
  }
  if (category != null)      updates.category = category;
  if (defaultAmount != null) {
    const parsedDefault = Number(defaultAmount);
    if (!Number.isFinite(parsedDefault) || parsedDefault <= 0) {
      res.status(400).json({ error: "defaultAmount must be a positive number" }); return;
    }
    updates.defaultAmount = Math.round((parsedDefault + Number.EPSILON) * 100) / 100;
  }
  if (isActive != null)      updates.isActive = isActive;

  const [template] = await db.update(expenseTemplatesTable).set(updates).where(eq(expenseTemplatesTable.id, id)).returning();
  if (!template) { res.status(404).json({ error: "Template not found" }); return; }
  res.json({ ...template, defaultAmount: parseFloat(String(template.defaultAmount)) });
});

// DELETE /api/expense-templates/:id
router.delete("/expense-templates/:id", requireAuth, requireExpenseTemplateAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const id = parseInt((req.params.id as string));
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [existing] = await db.select().from(expenseTemplatesTable).where(eq(expenseTemplatesTable.id, id));
  if (!existing) { res.status(404).json({ error: "Template not found" }); return; }

  if (!isPrimaryAdmin(user)) {
    if (!user.branchId || existing.branchId !== user.branchId) {
      res.status(404).json({ error: "Template not found" });
      return;
    }
  }

  await db.update(expensesTable).set({ templateId: null }).where(eq(expensesTable.templateId, id));
  await db.delete(expenseTemplatesTable).where(eq(expenseTemplatesTable.id, id));
  res.json({ message: "Template deleted" });
});

export default router;