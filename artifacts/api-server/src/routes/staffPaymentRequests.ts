import { Router, type IRouter, type Request, type Response } from "express";
import { eq, desc, and } from "drizzle-orm";
import {
  db,
  usersTable,
  staffPaymentRequestsTable,
  salariesTable,
  expensesTable,
} from "@workspace/db";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { isPrimaryAdmin } from "../lib/ownership";

const router: IRouter = Router();

const STAFF_ROLES = [
  "admin",
  "teacher",
  "psychologist",
  "accountant",
  "photographer",
  "designer",
  "marketer",
  "branch_manager",
  "receptionist",
];

const requireOwnRequestAccess = requireAccess({
  roles: STAFF_ROLES,
  permission: ["my_profile", "groups", "psychologist_earnings", "financial_requests"],
});

const requireAdminFinancialRequestAccess = requireAccess({
  roles: ["admin"],
  permission: "financial_requests",
});

// ─────────────────────────────────────────────────────────────────────────────
// STAFF PAYMENT REQUESTS — bonuses, expense reimbursements, advance requests.
// ─────────────────────────────────────────────────────────────────────────────

// GET /staff-payment-requests/my — staff sees strictly own requests
router.get(
  "/staff-payment-requests/my",
  requireAuth,
  requireOwnRequestAccess,
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;

    const rows = await db
      .select()
      .from(staffPaymentRequestsTable)
      .where(eq(staffPaymentRequestsTable.staffId, user.id))
      .orderBy(desc(staffPaymentRequestsTable.createdAt));
    res.json(rows.map(serializeRequest));
  },
);

// GET /staff-payment-requests — admin sees all (branch-scoped for non-primary admin)
router.get(
  "/staff-payment-requests",
  requireAuth,
  requireAdminFinancialRequestAccess,
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;

    if (!isPrimaryAdmin(user) && user.branchId == null) {
      res.json([]);
      return;
    }

    const baseQuery = db
      .select({
        request: staffPaymentRequestsTable,
        staffName: usersTable.name,
        staffRole: usersTable.role,
        staffEmail: usersTable.email,
        staffBranchId: usersTable.branchId,
      })
      .from(staffPaymentRequestsTable)
      .innerJoin(usersTable, eq(staffPaymentRequestsTable.staffId, usersTable.id));

    const rows = isPrimaryAdmin(user)
      ? await baseQuery.orderBy(desc(staffPaymentRequestsTable.createdAt))
      : await baseQuery
          .where(eq(usersTable.branchId, user.branchId!))
          .orderBy(desc(staffPaymentRequestsTable.createdAt));

    res.json(
      rows.map((r) => ({
        ...serializeRequest(r.request),
        staffName: r.staffName,
        staffRole: r.staffRole,
        staffEmail: r.staffEmail,
      })),
    );
  },
);

// POST /staff-payment-requests — staff submits a new request for self
router.post(
  "/staff-payment-requests",
  requireAuth,
  requireOwnRequestAccess,
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;

    const { type, amount, category, reason } = (req.body ?? {}) as {
      type?: unknown;
      amount?: unknown;
      category?: unknown;
      reason?: unknown;
    };
    const parsedAmount = Number.parseFloat(String(amount ?? ""));
    if (!type || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      res.status(400).json({ error: "type and positive amount are required" });
      return;
    }
    if (type !== "payment_request" && type !== "bonus_expense") {
      res.status(400).json({ error: "Invalid type" });
      return;
    }
    if (category != null && category !== "" && !["bonus", "materials", "transportation"].includes(String(category))) {
      res.status(400).json({ error: "Invalid category" });
      return;
    }

    const [created] = await db
      .insert(staffPaymentRequestsTable)
      .values({
        staffId: user.id,
        type,
        amount: parsedAmount,
        category: category ? (String(category) as "bonus" | "materials" | "transportation") : null,
        reason: typeof reason === "string" && reason.trim() ? reason.trim() : null,
        status: "pending",
      })
      .returning();

    res.status(201).json(serializeRequest(created));
  },
);

// PUT /staff-payment-requests/:id/approve — admin approves the request
router.put(
  "/staff-payment-requests/:id/approve",
  requireAuth,
  requireAdminFinancialRequestAccess,
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    if (!isPrimaryAdmin(user) && user.branchId == null) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const id = Number.parseInt(req.params.id as string, 10);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }

    const [existing] = await db
      .select()
      .from(staffPaymentRequestsTable)
      .where(eq(staffPaymentRequestsTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "Request not found" });
      return;
    }

    const [staff] = await db
      .select({ id: usersTable.id, name: usersTable.name, branchId: usersTable.branchId })
      .from(usersTable)
      .where(eq(usersTable.id, existing.staffId));

    if (!isPrimaryAdmin(user) && (!staff || staff.branchId !== user.branchId)) {
      res.status(404).json({ error: "Request not found" });
      return;
    }

    if (existing.status !== "pending") {
      res.status(409).json({ error: "Request is not pending" });
      return;
    }

    const { period, adminComment } = (req.body ?? {}) as { period?: unknown; adminComment?: unknown };
    const refPeriod =
      typeof period === "string" && period.trim()
        ? period.trim()
        : new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric" });

    const now = new Date();
    const referenceNumber = `REF-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${id}`;

    const expenseCategory: "salaries" | "materials" | "other" =
      existing.type === "bonus_expense"
        ? existing.category === "materials"
          ? "materials"
          : existing.category === "transportation"
            ? "other"
            : "salaries"
        : "salaries";

    const descParts: string[] = [];
    if (existing.type === "bonus_expense") {
      descParts.push(existing.category ?? "bonus");
    } else {
      descParts.push("payment request");
    }
    descParts.push(staff?.name ?? `#${existing.staffId}`);
    if (existing.reason) descParts.push(existing.reason);
    const description = `${descParts.join(" — ")} (${referenceNumber})`;

    const paidAtIso = now.toISOString().split("T")[0];

    const updated = await db.transaction(async (tx) => {
      const [salary] = await tx
        .insert(salariesTable)
        .values({
          employeeId: existing.staffId,
          amount: existing.amount,
          period: refPeriod,
          note: `${existing.type === "bonus_expense" ? `[${existing.category ?? "bonus"}] ` : "[request] "}${existing.reason ?? ""} ${referenceNumber}`.trim(),
          paidAt: paidAtIso,
          profitSharePercent: null,
        })
        .returning();

      await tx.insert(expensesTable).values({
        category: expenseCategory,
        description,
        amount: existing.amount,
        expenseDate: paidAtIso,
        notes: existing.reason || null,
        branchId: staff?.branchId ?? null,
        staffPaymentRequestId: id,
      });

      const [updatedReq] = await tx
        .update(staffPaymentRequestsTable)
        .set({
          status: "approved",
          referenceNumber,
          linkedPaymentId: salary.id,
          approvedAt: now,
          adminComment: typeof adminComment === "string" && adminComment.trim() ? adminComment.trim() : null,
        })
        .where(eq(staffPaymentRequestsTable.id, id))
        .returning();

      return updatedReq;
    });

    res.json(serializeRequest(updated));
  },
);

// PUT /staff-payment-requests/:id/reject — admin rejects (no money moves)
router.put(
  "/staff-payment-requests/:id/reject",
  requireAuth,
  requireAdminFinancialRequestAccess,
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    if (!isPrimaryAdmin(user) && user.branchId == null) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const id = Number.parseInt(req.params.id as string, 10);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }

    const [existing] = await db
      .select()
      .from(staffPaymentRequestsTable)
      .where(eq(staffPaymentRequestsTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "Request not found" });
      return;
    }

    if (!isPrimaryAdmin(user)) {
      const [staff] = await db
        .select({ branchId: usersTable.branchId })
        .from(usersTable)
        .where(eq(usersTable.id, existing.staffId));
      if (!staff || staff.branchId !== user.branchId) {
        res.status(404).json({ error: "Request not found" });
        return;
      }
    }

    if (existing.status !== "pending") {
      res.status(409).json({ error: "Request is not pending" });
      return;
    }

    const { adminComment } = (req.body ?? {}) as { adminComment?: unknown };
    const [updated] = await db
      .update(staffPaymentRequestsTable)
      .set({
        status: "rejected",
        rejectedAt: new Date(),
        adminComment: typeof adminComment === "string" && adminComment.trim() ? adminComment.trim() : null,
      })
      .where(eq(staffPaymentRequestsTable.id, id))
      .returning();

    res.json(serializeRequest(updated));
  },
);

// PUT /staff-payment-requests/:id/confirm-receipt — strictly owner-only (404 otherwise)
router.put(
  "/staff-payment-requests/:id/confirm-receipt",
  requireAuth,
  requireOwnRequestAccess,
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;

    const id = Number.parseInt(req.params.id as string, 10);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }

    const [existing] = await db
      .select()
      .from(staffPaymentRequestsTable)
      .where(and(eq(staffPaymentRequestsTable.id, id), eq(staffPaymentRequestsTable.staffId, user.id)));

    if (!existing) {
      res.status(404).json({ error: "Request not found" });
      return;
    }
    if (existing.status !== "approved") {
      res.status(409).json({ error: "Request not approved yet" });
      return;
    }
    if (existing.receiptConfirmedAt) {
      res.status(409).json({ error: "Already confirmed" });
      return;
    }

    const [updated] = await db
      .update(staffPaymentRequestsTable)
      .set({ receiptConfirmedAt: new Date() })
      .where(and(eq(staffPaymentRequestsTable.id, id), eq(staffPaymentRequestsTable.staffId, user.id)))
      .returning();

    res.json(serializeRequest(updated));
  },
);

// DELETE /staff-payment-requests/:id — admin deletes the request
router.delete(
  "/staff-payment-requests/:id",
  requireAuth,
  requireAdminFinancialRequestAccess,
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    if (!isPrimaryAdmin(user) && user.branchId == null) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const id = Number.parseInt(req.params.id as string, 10);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }

    if (!isPrimaryAdmin(user)) {
      const [existing] = await db
        .select({ staffId: staffPaymentRequestsTable.staffId })
        .from(staffPaymentRequestsTable)
        .where(eq(staffPaymentRequestsTable.id, id));
      if (!existing) {
        res.status(404).json({ error: "Request not found" });
        return;
      }
      const [staff] = await db
        .select({ branchId: usersTable.branchId })
        .from(usersTable)
        .where(eq(usersTable.id, existing.staffId));
      if (!staff || staff.branchId !== user.branchId) {
        res.status(404).json({ error: "Request not found" });
        return;
      }
    }

    const result = await db
      .delete(staffPaymentRequestsTable)
      .where(eq(staffPaymentRequestsTable.id, id))
      .returning({ id: staffPaymentRequestsTable.id });

    if (result.length === 0) {
      res.status(404).json({ error: "Request not found" });
      return;
    }

    res.json({ success: true });
  },
);

function serializeRequest(r: typeof staffPaymentRequestsTable.$inferSelect) {
  return {
    ...r,
    amount: r.amount,
    createdAt: r.createdAt.toISOString(),
    approvedAt: r.approvedAt?.toISOString() ?? null,
    rejectedAt: r.rejectedAt?.toISOString() ?? null,
    receiptConfirmedAt: r.receiptConfirmedAt?.toISOString() ?? null,
  };
}

export default router;
