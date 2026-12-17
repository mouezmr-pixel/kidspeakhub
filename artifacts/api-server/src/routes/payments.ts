import { Router, type IRouter, type Request, type Response } from "express";
import { eq, and, inArray, sql, desc } from "drizzle-orm";
import { db, roundMoney, paymentsTable, paymentTransactionsTable, paymentEditsTable, studentsTable, levelsTable, usersTable, groupsTable, groupStudentsTable } from "@workspace/db";
import { CreatePaymentBody, UpdatePaymentBody, GetPaymentParams, ListPaymentsQueryParams } from "@workspace/api-zod";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { getAccessibleStudentIds, getAccessibleStudent, getAccessiblePayment } from "../lib/ownership";
import { logger } from "../lib/logger";
import { createNotification } from "./notifications";

const router: IRouter = Router();
const VALID_PAYMENT_METHODS = ["cash", "bank_transfer", "cheque", "online"] as const;

class HttpValidationError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function resolveAutoPaymentStatus(
  amountPaid: number,
  netTotal: number,
  requestedStatus?: string,
): "paid" | "partially_paid" | "overdue" | "pending" {
  if (amountPaid >= netTotal) return "paid";
  if (amountPaid > 0) return "partially_paid";
  if (requestedStatus === "overdue") return "overdue";
  return "pending";
}

async function ensureLegacyInitialTransaction(
  txDb: typeof db,
  payment: typeof paymentsTable.$inferSelect,
): Promise<number> {
  const existing = await txDb
    .select({ id: paymentTransactionsTable.id, amount: paymentTransactionsTable.amount })
    .from(paymentTransactionsTable)
    .where(eq(paymentTransactionsTable.paymentId, payment.id));

  const legacyPaid = roundMoney(payment.amountPaid);
  if (existing.length === 0 && legacyPaid > 0) {
    const fallbackDate = payment.paidAt
      ? payment.paidAt.toISOString().split("T")[0]
      : (payment.dueDate || new Date().toISOString().split("T")[0]);
    await txDb.insert(paymentTransactionsTable).values({
      paymentId: payment.id,
      amount: legacyPaid,
      paymentMethod: "cash",
      transactionDate: fallbackDate,
      notes: "Legacy initial payment",
    });
    return legacyPaid;
  }

  return roundMoney(existing.reduce((sum, row) => sum + roundMoney(row.amount), 0));
}

async function enrichPayment(payment: typeof paymentsTable.$inferSelect) {
  const [row] = await db
    .select({
      studentName: studentsTable.name,
      parentName: usersTable.name,
      levelName: levelsTable.name,
    })
    .from(studentsTable)
    .leftJoin(usersTable, eq(studentsTable.parentId, usersTable.id))
    .leftJoin(
      levelsTable,
      payment.levelId ? eq(levelsTable.id, payment.levelId) : sql<boolean>`false`,
    )
    .where(eq(studentsTable.id, payment.studentId));

  const amountDue = roundMoney(payment.amountDue);
  const discount = roundMoney(payment.discount ?? 0);
  const amountPaid = roundMoney(payment.amountPaid);
  const netTotal = roundMoney(Math.max(0, amountDue - discount));
  const balance =
    payment.status === "cancelled" || payment.status === "refunded"
      ? 0
      : roundMoney(Math.max(0, netTotal - amountPaid));

  return {
    ...payment,
    amountDue,
    discount,
    netTotal,
    balance,
    amountPaid,
    paidAt: payment.paidAt?.toISOString() ?? null,
    createdAt: payment.createdAt.toISOString(),
    studentName: row?.studentName ?? "",
    levelName: row?.levelName ?? null,
    parentName: row?.parentName ?? null,
  };
}

router.get(
  "/payments",
  requireAuth,
  requireAccess({
    roles: ["admin", "accountant", "parent", "branch_manager", "receptionist"],
    permission: "payments",
  }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const params = ListPaymentsQueryParams.safeParse(req.query);

    const accessibleStudentIds = await getAccessibleStudentIds(user);
    if (accessibleStudentIds !== null && accessibleStudentIds.length === 0) {
      res.json([]);
      return;
    }

    const conditions = [];
    if (accessibleStudentIds !== null) {
      conditions.push(inArray(paymentsTable.studentId, accessibleStudentIds));
    }
    if (params.success) {
      if (params.data.studentId) conditions.push(eq(paymentsTable.studentId, params.data.studentId));
      if (params.data.status) conditions.push(eq(paymentsTable.status, params.data.status as any));
      if (params.data.levelId) conditions.push(eq(paymentsTable.levelId, params.data.levelId));
    }

    const payments = await db
      .select()
      .from(paymentsTable)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(paymentsTable.dueDate);

    const enriched = await Promise.all(payments.map(enrichPayment));
    res.json(enriched);
  },
);

router.post(
  "/payments",
  requireAuth,
  requireAccess({ roles: ["admin", "accountant", "branch_manager", "receptionist"], permission: "payments" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const parsed = CreatePaymentBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    const student = await getAccessibleStudent(user, parsed.data.studentId);
    if (!student) {
      res.status(404).json({ error: "Student not found" });
      return;
    }

    const amountDue = roundMoney(parsed.data.amountDue);
    const discount = roundMoney(parsed.data.discount ?? (req.body as any)?.discount ?? 0);
    const amountPaid = roundMoney(parsed.data.amountPaid);

    if (!Number.isFinite(amountDue) || amountDue <= 0) {
      res.status(400).json({ error: "يجب أن يكون مبلغ الفاتورة أكبر من صفر / amountDue must be a positive number" });
      return;
    }
    if (!Number.isFinite(discount) || discount < 0) {
      res.status(400).json({ error: "الخصم لا يمكن أن يكون سالباً / discount cannot be negative" });
      return;
    }
    if (discount > amountDue) {
      res.status(400).json({ error: "الخصم لا يمكن أن يتجاوز قيمة الفاتورة / discount cannot exceed amountDue" });
      return;
    }
    if (!Number.isFinite(amountPaid) || amountPaid < 0) {
      res.status(400).json({ error: "المبلغ المدفوع لا يمكن أن يكون سالباً / amountPaid cannot be negative" });
      return;
    }

    const netTotal = roundMoney(Math.max(0, amountDue - discount));
    if (amountPaid > netTotal) {
      res.status(400).json({ error: "المبلغ المدفوع يتجاوز صافي الفاتورة / amountPaid exceeds net total after discount" });
      return;
    }

    const autoStatus = resolveAutoPaymentStatus(amountPaid, netTotal, parsed.data.status);
    const rawDue = parsed.data.dueDate;
    const dueDate = rawDue && rawDue instanceof Date && !isNaN(rawDue.getTime())
      ? rawDue.toISOString().split("T")[0]
      : new Date().toISOString().split("T")[0];
    const rawMethod = (req.body as any)?.paymentMethod;
    const method = VALID_PAYMENT_METHODS.includes(rawMethod) ? rawMethod : "cash";

    const payment = await db.transaction(async (txDb) => {
      const [created] = await txDb.insert(paymentsTable).values({
        studentId: parsed.data.studentId,
        levelId: parsed.data.levelId ?? null,
        amountDue,
        discount,
        amountPaid,
        status: autoStatus,
        dueDate: dueDate ?? new Date().toISOString().split("T")[0],
        notes: parsed.data.notes ?? null,
        paidAt: autoStatus === "paid" ? new Date() : null,
      }).returning();

      if (created && amountPaid > 0) {
        await txDb.insert(paymentTransactionsTable).values({
          paymentId: created.id,
          amount: amountPaid,
          paymentMethod: method,
          transactionDate: new Date().toISOString().split("T")[0],
          notes: parsed.data.notes ?? "Initial payment",
        });
      }
      return created;
    });

    if (!payment) {
      res.status(500).json({ error: "Failed to create payment" });
      return;
    }

    const enriched = await enrichPayment(payment);

    // Notify the parent (if student has one) that a payment/invoice was recorded
    const [studentRow] = await db
      .select({ parentId: studentsTable.parentId, name: studentsTable.name })
      .from(studentsTable)
      .where(eq(studentsTable.id, parsed.data.studentId));
    if (studentRow?.parentId) {
      const statusLabel = autoStatus === "paid" ? "تم استلام الدفع" : amountPaid > 0 ? "تسجيل دفعة جزئية" : "فاتورة جديدة";
      await createNotification(
        studentRow.parentId,
        "payment_received",
        `${statusLabel} — ${studentRow.name}`,
        `المبلغ المدفوع: ${amountPaid} دج`,
        "/payments"
      );
    }

    res.status(201).json(enriched);
});

router.get(
  "/payments/:id",
  requireAuth,
  requireAccess({
    roles: ["admin", "accountant", "parent", "branch_manager", "receptionist"],
    permission: "payments",
  }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const params = GetPaymentParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const access = await getAccessiblePayment(user, params.data.id);
    if (!access) {
      res.status(404).json({ error: "Payment not found" });
      return;
    }

    res.json(await enrichPayment(access.payment));
  },
);

router.put(
  "/payments/:id",
  requireAuth,
  requireAccess({ roles: ["admin", "accountant"], permission: "payments" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const params = GetPaymentParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const parsed = UpdatePaymentBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    const access = await getAccessiblePayment(user, params.data.id);
    if (!access) {
      res.status(404).json({ error: "Payment not found" });
      return;
    }
    const oldPayment = access.payment;
    if (oldPayment.status === "cancelled" || oldPayment.status === "refunded") {
      res.status(400).json({ error: "لا يمكن تعديل فاتورة ملغاة أو مستردة / Cannot update a cancelled or refunded invoice" });
      return;
    }

    if (parsed.data.amountPaid !== undefined && (!Number.isFinite(parsed.data.amountPaid) || parsed.data.amountPaid < 0)) {
      res.status(400).json({ error: "amountPaid cannot be negative" });
      return;
    }
    if (parsed.data.discount !== undefined && (!Number.isFinite(parsed.data.discount) || parsed.data.discount < 0)) {
      res.status(400).json({ error: "discount cannot be negative" });
      return;
    }

    const updateData: Record<string, unknown> = {};
    if (parsed.data.amountDue !== undefined) updateData.amountDue = roundMoney(parsed.data.amountDue);
    if (parsed.data.amountPaid !== undefined) updateData.amountPaid = roundMoney(parsed.data.amountPaid);
    if (parsed.data.discount !== undefined) updateData.discount = roundMoney(parsed.data.discount);
    if (parsed.data.dueDate !== undefined) updateData.dueDate = parsed.data.dueDate;
    if (parsed.data.notes !== undefined) updateData.notes = parsed.data.notes;

    const finalAmountDue = roundMoney(updateData.amountDue ?? oldPayment.amountDue);
    const finalDiscount = roundMoney(updateData.discount ?? oldPayment.discount ?? 0);
    if (finalDiscount > finalAmountDue) {
      res.status(400).json({ error: "الخصم لا يمكن أن يتجاوز قيمة الفاتورة / Discount cannot exceed amount due" });
      return;
    }

    const finalAmountPaid = roundMoney(updateData.amountPaid ?? oldPayment.amountPaid);
    const finalNetTotal = roundMoney(Math.max(0, finalAmountDue - finalDiscount));
    if (finalAmountPaid > finalNetTotal) {
      res.status(400).json({ error: "المبلغ المدفوع يتجاوز صافي الفاتورة / Amount paid exceeds net total" });
      return;
    }

    const autoStatus = resolveAutoPaymentStatus(finalAmountPaid, finalNetTotal, parsed.data.status ?? oldPayment.status);
    updateData.status = autoStatus;
    if (autoStatus === "paid" && !oldPayment.paidAt) {
      updateData.paidAt = new Date();
    } else if (autoStatus !== "paid") {
      updateData.paidAt = null;
    }

  const [payment] = await db.update(paymentsTable).set(updateData).where(eq(paymentsTable.id, params.data.id)).returning();
  if (!payment) {
    res.status(404).json({ error: "Payment not found" });
    return;
  }

  const changes: Record<string, { old: unknown; new: unknown }> = {};
  const oldAmountDue = parseFloat(oldPayment.amountDue as unknown as string);
  const newAmountDue = parseFloat(payment.amountDue as unknown as string);
  if (oldAmountDue !== newAmountDue) changes.amountDue = { old: oldAmountDue, new: newAmountDue };

  const oldDiscount = parseFloat((oldPayment.discount ?? "0") as unknown as string);
  const newDiscount = parseFloat((payment.discount ?? "0") as unknown as string);
  if (oldDiscount !== newDiscount) changes.discount = { old: oldDiscount, new: newDiscount };

  const oldAmountPaid = parseFloat((oldPayment.amountPaid ?? "0") as unknown as string);
  const newAmountPaid = parseFloat((payment.amountPaid ?? "0") as unknown as string);
  if (oldAmountPaid !== newAmountPaid) changes.amountPaid = { old: oldAmountPaid, new: newAmountPaid };

  if (oldPayment.status !== payment.status) changes.status = { old: oldPayment.status, new: payment.status };
  if (oldPayment.dueDate !== payment.dueDate) changes.dueDate = { old: oldPayment.dueDate, new: payment.dueDate };
  if (oldPayment.notes !== payment.notes) changes.notes = { old: oldPayment.notes, new: payment.notes };

  if (Object.keys(changes).length > 0) {
    await db.insert(paymentEditsTable).values({
      paymentId: payment.id,
      editedBy: user.id,
      changes,
    });
    logger.info({ action: "payment_updated", userId: user.id, paymentId: payment.id, changes }, "Payment audit log");
  }

  // Notify parent that payment was updated
  const [studentRow] = await db
    .select({ parentId: studentsTable.parentId, name: studentsTable.name })
    .from(studentsTable)
    .where(eq(studentsTable.id, payment.studentId));
  if (studentRow?.parentId) {
    await createNotification(
      studentRow.parentId,
      "payment",
      "تم تحديث الدفعة",
      `تم تحديث بيانات دفعة ${studentRow.name}`,
      "/payments"
    );
  }

  res.json(await enrichPayment(payment));
});

router.delete(
  "/payments/:id",
  requireAuth,
  requireAccess({ roles: ["admin", "accountant"], permission: "payments" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const params = GetPaymentParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const access = await getAccessiblePayment(user, params.data.id);
    if (!access) {
      res.status(404).json({ error: "Payment not found" });
      return;
    }

    const txs = await db
      .select({ id: paymentTransactionsTable.id })
      .from(paymentTransactionsTable)
      .where(eq(paymentTransactionsTable.paymentId, params.data.id));

    if (roundMoney(access.payment.amountPaid) > 0 || txs.length > 0) {
      res.status(409).json({
        error: "لا يمكن حذف فاتورة مسجّل عليها دفعات؛ استخدم مسار الإلغاء أو الاسترداد / Cannot delete invoice with recorded payments; use refund/cancel instead",
      });
      return;
    }

    await db.delete(paymentsTable).where(eq(paymentsTable.id, params.data.id));
    res.json({ message: "Invoice deleted." });
  },
);

router.post(
  "/payments/:id/refund",
  requireAuth,
  requireAccess({ roles: ["admin", "accountant"], permission: "payments" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const params = GetPaymentParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const access = await getAccessiblePayment(user, params.data.id);
    if (!access) {
      res.status(404).json({ error: "Payment not found" });
      return;
    }
    const payment = access.payment;
    if (payment.status === "cancelled" || payment.status === "refunded") {
      res.status(400).json({ error: "الفاتورة ملغاة أو مستردة بالفعل / Invoice is already cancelled or refunded" });
      return;
    }

    const { amount: rawAmount, reason, paymentMethod, transactionDate } = req.body as any;
    const method = VALID_PAYMENT_METHODS.includes(paymentMethod) ? paymentMethod : "cash";
    const txDate = transactionDate && String(transactionDate).trim()
      ? String(transactionDate).trim()
      : new Date().toISOString().split("T")[0];

    try {
      const updated = await db.transaction(async (txDb) => {
        const currentPaid = await ensureLegacyInitialTransaction(txDb as unknown as typeof db, payment);
        const due = roundMoney(payment.amountDue);
        const discount = roundMoney(payment.discount ?? 0);
        const netTotal = roundMoney(Math.max(0, due - discount));

        if (currentPaid <= 0) {
          if (rawAmount !== undefined && rawAmount !== null && rawAmount !== "" && Number(rawAmount) > 0) {
            throw new HttpValidationError(400, "لا يوجد مبلغ مدفوع لاسترداده / No paid amount to refund");
          }
          const [cancelledRow] = await txDb
            .update(paymentsTable)
            .set({ status: "cancelled", paidAt: null })
            .where(eq(paymentsTable.id, payment.id))
            .returning();

          const auditChanges = {
            status: { old: payment.status, new: "cancelled" },
            reason: { old: null, new: reason?.trim() || "Cancelled" },
          };
          await txDb.insert(paymentEditsTable).values({
            paymentId: payment.id,
            editedBy: user.id,
            changes: auditChanges,
          });
          logger.info({ action: "payment_cancelled", userId: user.id, paymentId: payment.id, changes: auditChanges }, "Payment cancellation audit log");
          return { payment: cancelledRow, refundTx: null, refundAmount: 0 };
        }

        const refundAmount =
          rawAmount !== undefined && rawAmount !== null && rawAmount !== ""
            ? roundMoney(rawAmount)
            : currentPaid;

        if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
          throw new HttpValidationError(400, "قيمة الاسترداد يجب أن تكون أكبر من صفر / Refund amount must be positive");
        }
        if (refundAmount > currentPaid) {
          throw new HttpValidationError(400, "قيمة الاسترداد تتجاوز المبلغ المدفوع / Refund amount exceeds total paid");
        }

        const [refundTx] = await txDb.insert(paymentTransactionsTable).values({
          paymentId: payment.id,
          amount: roundMoney(-refundAmount),
          paymentMethod: method,
          transactionDate: txDate,
          notes: reason?.trim() ? `Refund: ${reason.trim()}` : "Refund / استرداد",
        }).returning();

        const newPaid = roundMoney(Math.max(0, currentPaid - refundAmount));
        const newStatus = newPaid <= 0 ? "refunded" : newPaid >= netTotal ? "paid" : "partially_paid";

        const [updatedRow] = await txDb
          .update(paymentsTable)
          .set({
            amountPaid: newPaid,
            status: newStatus as any,
            paidAt: newStatus === "paid" ? (payment.paidAt ?? new Date()) : null,
          })
          .where(eq(paymentsTable.id, payment.id))
          .returning();

        const auditChanges = {
          refundTransaction: {
            old: null,
            new: {
              transactionId: refundTx.id,
              amount: refundTx.amount,
              paymentMethod: refundTx.paymentMethod,
              transactionDate: refundTx.transactionDate,
              notes: refundTx.notes ?? null,
            },
          },
          amountPaid: { old: currentPaid, new: newPaid },
          status: { old: payment.status, new: newStatus },
        };
        await txDb.insert(paymentEditsTable).values({
          paymentId: payment.id,
          editedBy: user.id,
          changes: auditChanges,
        });
        logger.info({ action: "payment_refunded", userId: user.id, paymentId: payment.id, refundTxId: refundTx.id, changes: auditChanges }, "Payment refund audit log");

        return { payment: updatedRow, refundTx, refundAmount };
      });

      const [studentRow] = await db
        .select({ parentId: studentsTable.parentId, name: studentsTable.name })
        .from(studentsTable)
        .where(eq(studentsTable.id, payment.studentId));
      if (studentRow?.parentId) {
        const msg = updated.refundAmount > 0
          ? `تم تسجيل استرداد بقيمة ${updated.refundAmount} دج`
          : "تم إلغاء الفاتورة";
        await createNotification(
          studentRow.parentId,
          "payment",
          `${updated.refundAmount > 0 ? "استرداد مالي" : "إلغاء فاتورة"} — ${studentRow.name}`,
          msg,
          "/payments"
        );
      }

      const enriched = updated.payment ? await enrichPayment(updated.payment) : null;
      res.json({
        payment: enriched,
        refundTransaction: updated.refundTx
          ? { ...updated.refundTx, createdAt: updated.refundTx.createdAt.toISOString() }
          : null,
      });
    } catch (err) {
      if (err instanceof HttpValidationError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      throw err;
    }
  },
);

router.get(
  "/payments/:id/edits",
  requireAuth,
  requireAccess({ roles: ["admin", "accountant"], permission: "payments" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const paymentId = parseInt((req.params.id as string), 10);
    if (isNaN(paymentId)) {
      res.status(400).json({ error: "Invalid payment id" });
      return;
    }

    const access = await getAccessiblePayment(user, paymentId);
    if (!access) {
      res.status(404).json({ error: "Payment not found" });
      return;
    }

  const edits = await db
    .select({
      id: paymentEditsTable.id,
      editedAt: paymentEditsTable.editedAt,
      changes: paymentEditsTable.changes,
      editorId: usersTable.id,
      editorName: usersTable.name,
    })
    .from(paymentEditsTable)
    .leftJoin(usersTable, eq(paymentEditsTable.editedBy, usersTable.id))
    .where(eq(paymentEditsTable.paymentId, paymentId))
    .orderBy(desc(paymentEditsTable.editedAt));

  res.json(edits.map(e => ({
    id: e.id,
    editedAt: e.editedAt instanceof Date ? e.editedAt.toISOString() : e.editedAt,
    changes: e.changes,
    editedBy: { id: e.editorId ?? null, name: e.editorName ?? null },
  })));
});

router.get(
  "/payments/:id/receipt",
  requireAuth,
  requireAccess({
    roles: ["admin", "accountant", "parent", "branch_manager", "receptionist"],
    permission: "payments",
  }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const params = GetPaymentParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const access = await getAccessiblePayment(user, params.data.id);
    if (!access) {
      res.status(404).json({ error: "Payment not found" });
      return;
    }
    const payment = access.payment;

    const enriched = await enrichPayment(payment);
    const amountDue = payment.amountDue;
    const discount = payment.discount ?? 0;
    const netTotal = Math.max(0, amountDue - discount);
    const amountPaid = payment.amountPaid;

    res.json({
      receiptNumber: `RCP-${payment.id.toString().padStart(5, "0")}`,
      studentName: enriched.studentName,
      parentName: enriched.parentName,
      levelName: enriched.levelName,
      amountDue,
      discount,
      netTotal,
      amountPaid,
      balance: Math.max(0, netTotal - amountPaid),
      status: payment.status,
      dueDate: payment.dueDate,
      paidAt: payment.paidAt?.toISOString() ?? null,
      notes: payment.notes ?? null,
      issuedAt: new Date().toISOString(),
    });
  },
);

// ── TRANSACTION ROUTES ────────────────────────────────────────────────────────

router.get(
  "/payments/:id/transactions",
  requireAuth,
  requireAccess({
    roles: ["admin", "accountant", "parent", "branch_manager", "receptionist"],
    permission: "payments",
  }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const paymentId = parseInt((req.params.id as string), 10);
    if (isNaN(paymentId)) { res.status(400).json({ error: "Invalid payment id" }); return; }

    const access = await getAccessiblePayment(user, paymentId);
    if (!access) { res.status(404).json({ error: "Payment not found" }); return; }

    const txs = await db.select().from(paymentTransactionsTable)
      .where(eq(paymentTransactionsTable.paymentId, paymentId))
      .orderBy(desc(paymentTransactionsTable.transactionDate));

    res.json(txs.map((tx) => ({
      ...tx,
      amount: tx.amount,
      createdAt: tx.createdAt.toISOString(),
    })));
  },
);

router.post(
  "/payments/:id/transactions",
  requireAuth,
  requireAccess({ roles: ["admin", "accountant", "branch_manager", "receptionist"], permission: "payments" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const paymentId = parseInt((req.params.id as string), 10);
    if (isNaN(paymentId)) { res.status(400).json({ error: "Invalid payment id" }); return; }

    const access = await getAccessiblePayment(user, paymentId);
    if (!access) { res.status(404).json({ error: "Payment not found" }); return; }
    const payment = access.payment;

    if (payment.status === "cancelled" || payment.status === "refunded") {
      res.status(400).json({ error: "لا يمكن تسجيل دفعة على فاتورة ملغاة أو مستردة / Cannot add payment to a cancelled or refunded invoice" });
      return;
    }

    const { amount, paymentMethod, transactionDate, notes, discount: discountRaw } = req.body as any;
    const parsedAmount = roundMoney(amount);
    if (amount === undefined || amount === null || amount === "" || !Number.isFinite(Number(amount)) || parsedAmount <= 0) {
      res.status(400).json({ error: "المبلغ يجب أن يكون أكبر من صفر / Valid positive amount is required." }); return;
    }
    if (!transactionDate || !String(transactionDate).trim()) {
      res.status(400).json({ error: "تاريخ الدفع مطلوب / Transaction date is required." }); return;
    }

    const due = roundMoney(payment.amountDue);
    let newDiscountValue = roundMoney(payment.discount ?? 0);
    if (discountRaw !== undefined && discountRaw !== null && discountRaw !== "") {
      const parsedDiscount = roundMoney(discountRaw);
      if (!Number.isFinite(Number(discountRaw)) || parsedDiscount < 0) {
        res.status(400).json({ error: "الخصم لا يمكن أن يكون سالباً / Discount cannot be negative." }); return;
      }
      if (parsedDiscount > due) {
        res.status(400).json({ error: "الخصم لا يمكن أن يتجاوز قيمة الفاتورة / Discount cannot exceed amount due." }); return;
      }
      newDiscountValue = parsedDiscount;
    }

    const method = VALID_PAYMENT_METHODS.includes(paymentMethod) ? paymentMethod : "cash";
    const oldAmountPaid = roundMoney(payment.amountPaid ?? 0);
    const oldDiscount = roundMoney(payment.discount ?? 0);
    const oldStatus = payment.status;

    try {
      const result = await db.transaction(async (txDb) => {
        const currentPaid = await ensureLegacyInitialTransaction(txDb as unknown as typeof db, payment);
        const newDiscount = roundMoney(newDiscountValue);
        const netTotal = roundMoney(Math.max(0, due - newDiscount));
        const remainingBalance = roundMoney(Math.max(0, netTotal - currentPaid));

        if (parsedAmount > remainingBalance) {
          throw new HttpValidationError(
            400,
            `المبلغ المدفوع (${parsedAmount} دج) يتجاوز الرصيد المتبقي (${remainingBalance} دج) / Payment exceeds remaining balance (${remainingBalance})`,
          );
        }

        const [tx] = await txDb.insert(paymentTransactionsTable).values({
          paymentId,
          amount: parsedAmount,
          paymentMethod: method,
          transactionDate: String(transactionDate).trim(),
          notes: notes?.trim() || null,
        }).returning();

        const newPaid = roundMoney(currentPaid + parsedAmount);
        const newStatus = resolveAutoPaymentStatus(newPaid, netTotal);

        await txDb.update(paymentsTable)
          .set({
            amountPaid: newPaid,
            discount: newDiscount,
            status: newStatus as any,
            paidAt: newStatus === "paid" ? new Date() : null,
          })
          .where(eq(paymentsTable.id, paymentId));

        const auditChanges: Record<string, { old: unknown; new: unknown }> = {
          transactionAdded: {
            old: null,
            new: {
              transactionId: tx.id,
              amount: tx.amount,
              paymentMethod: tx.paymentMethod,
              transactionDate: tx.transactionDate,
              notes: tx.notes ?? null,
            },
          },
          amountPaid: { old: oldAmountPaid, new: newPaid },
          status: { old: oldStatus, new: newStatus },
        };
        if (newDiscount !== oldDiscount) {
          auditChanges.discount = { old: oldDiscount, new: newDiscount };
        }

        await txDb.insert(paymentEditsTable).values({
          paymentId,
          editedBy: user.id,
          changes: auditChanges,
        });
        logger.info({ action: "transaction_added", userId: user.id, paymentId, txId: tx.id, changes: auditChanges }, "Payment transaction audit log");

        return { tx, newPaid, newStatus, remainingAfter: roundMoney(Math.max(0, netTotal - newPaid)) };
      });

      const [studentRow] = await db
        .select({ parentId: studentsTable.parentId, name: studentsTable.name })
        .from(studentsTable)
        .where(eq(studentsTable.id, payment.studentId));
      if (studentRow?.parentId) {
        const statusLabel = result.newStatus === "paid" ? "تم استلام كامل الدفع" : "تسجيل دفعة جزئية";
        await createNotification(
          studentRow.parentId,
          "payment_received",
          `${statusLabel} — ${studentRow.name}`,
          `المبلغ المدفوع: ${parsedAmount} دج · المتبقي: ${result.remainingAfter} دج`,
          "/payments"
        );
      }

      res.status(201).json({ ...result.tx, amount: roundMoney(result.tx.amount), createdAt: result.tx.createdAt.toISOString() });
    } catch (err) {
      if (err instanceof HttpValidationError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      throw err;
    }
  },
);

router.delete(
  "/payments/:paymentId/transactions/:txId",
  requireAuth,
  requireAccess({ roles: ["admin", "accountant"], permission: "payments" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const paymentId = parseInt((req.params.paymentId as string), 10);
    const txId = parseInt((req.params.txId as string), 10);
    if (isNaN(paymentId) || isNaN(txId)) { res.status(400).json({ error: "Invalid ids" }); return; }

    const access = await getAccessiblePayment(user, paymentId);
    if (!access) { res.status(404).json({ error: "Payment not found" }); return; }

    const [tx] = await db
      .select()
      .from(paymentTransactionsTable)
      .where(and(eq(paymentTransactionsTable.id, txId), eq(paymentTransactionsTable.paymentId, paymentId)));
    if (!tx) { res.status(404).json({ error: "Transaction not found" }); return; }

    const oldAmountPaid = parseFloat((access.payment.amountPaid ?? "0") as unknown as string);
    const oldStatus = access.payment.status;

    await db.delete(paymentTransactionsTable).where(
      and(eq(paymentTransactionsTable.id, txId), eq(paymentTransactionsTable.paymentId, paymentId))
    );

    // Recompute amountPaid
    const [payment] = await db.select().from(paymentsTable).where(eq(paymentsTable.id, paymentId));
    if (payment) {
      const [agg] = await db.select({ total: sql<string>`COALESCE(SUM(amount), 0)` })
        .from(paymentTransactionsTable).where(eq(paymentTransactionsTable.paymentId, paymentId));
      const newPaid = roundMoney(Math.max(0, roundMoney(agg?.total ?? 0)));
      const due = roundMoney(payment.amountDue);
      const existingDiscount = roundMoney(payment.discount ?? 0);
      const netTotal = roundMoney(Math.max(0, due - existingDiscount));
      const newStatus = resolveAutoPaymentStatus(newPaid, netTotal);
      await db.update(paymentsTable)
        .set({ amountPaid: newPaid, status: newStatus as any, paidAt: newStatus === "paid" ? (payment.paidAt ?? new Date()) : null })
        .where(eq(paymentsTable.id, paymentId));

      const auditChanges = {
        transactionDeleted: {
          old: {
            transactionId: tx.id,
            amount: tx.amount,
            paymentMethod: tx.paymentMethod,
            transactionDate: tx.transactionDate,
            notes: tx.notes ?? null,
          },
          new: null,
        },
        amountPaid: { old: oldAmountPaid, new: newPaid },
        status: { old: oldStatus, new: newStatus },
      };

      await db.insert(paymentEditsTable).values({
        paymentId,
        editedBy: user.id,
        changes: auditChanges,
      });
      logger.info({ action: "transaction_deleted", userId: user.id, paymentId, txId, changes: auditChanges }, "Payment transaction audit log");
    }

    res.json({ message: "Transaction deleted." });
  },
);

// ── RECEIPT PER TRANSACTION ───────────────────────────────────────────────────

router.get(
  "/transactions/:txId/receipt",
  requireAuth,
  requireAccess({
    roles: ["admin", "accountant", "parent", "branch_manager", "receptionist"],
    permission: "payments",
  }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const txId = parseInt((req.params.txId as string), 10);
    if (isNaN(txId)) { res.status(400).json({ error: "Invalid transaction id" }); return; }

    const [tx] = await db.select().from(paymentTransactionsTable).where(eq(paymentTransactionsTable.id, txId));
    if (!tx) { res.status(404).json({ error: "Transaction not found" }); return; }

    const access = await getAccessiblePayment(user, tx.paymentId);
    if (!access) { res.status(404).json({ error: "Payment not found" }); return; }
    const payment = access.payment;

  const enriched = await enrichPayment(payment);

  const amountDue = payment.amountDue;
  const discount = payment.discount ?? 0;
  const netTotal = Math.max(0, amountDue - discount);
  const amountPaid = payment.amountPaid;
  const remaining = Math.max(0, netTotal - amountPaid);

  res.json({
    receiptNumber: `TXN-${tx.id.toString().padStart(5, "0")}`,
    studentName: enriched.studentName,
    parentName: enriched.parentName,
    levelName: enriched.levelName,
    amountDue,
    discount,
    netTotal,
    transactionAmount: tx.amount,
    totalPaid: amountPaid,
    balance: remaining,
    paymentMethod: tx.paymentMethod,
    transactionDate: tx.transactionDate,
    notes: tx.notes ?? null,
    issuedAt: new Date().toISOString(),
  });
});

// ── ENROLLMENT RECEIPT (full: financial + educational) ────────────────────────
router.get(
  "/payments/:id/enrollment-receipt",
  requireAuth,
  requireAccess({
    roles: ["admin", "accountant", "parent", "branch_manager", "receptionist"],
    permission: "payments",
  }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const paymentId = parseInt((req.params.id as string), 10);
    if (isNaN(paymentId)) { res.status(400).json({ error: "Invalid payment id" }); return; }

    const access = await getAccessiblePayment(user, paymentId);
    if (!access) { res.status(404).json({ error: "Payment not found" }); return; }
    const payment = access.payment;

  const enriched = await enrichPayment(payment);
  const amountDue = payment.amountDue;
  const discount = payment.discount ?? 0;
  const netTotal = Math.max(0, amountDue - discount);
  const amountPaid = payment.amountPaid;
  const balance = Math.max(0, netTotal - amountPaid);

  // Fetch full student record for fallback level + teacher
  const [studentRecord] = await db
    .select({ levelId: studentsTable.levelId, teacherId: studentsTable.teacherId })
    .from(studentsTable)
    .where(eq(studentsTable.id, payment.studentId));

  // Level: payment.levelId takes priority; fall back to student.levelId
  let levelName: string | null = enriched.levelName;
  if (!levelName && studentRecord?.levelId) {
    const [lvl] = await db.select({ name: levelsTable.name }).from(levelsTable).where(eq(levelsTable.id, studentRecord.levelId));
    levelName = lvl?.name ?? null;
  }

  // Fetch student's group (most recently joined)
  let groupName: string | null = null;
  let teacherName: string | null = null;
  let schedule: string | null = null;
  let recurringDays: string | null = null;
  let sessionStartTime: string | null = null;
  let sessionDurationMins: number | null = null;
  let isAssigned = false;

  try {
    const groupLinks = await db.select({ groupId: groupStudentsTable.groupId })
      .from(groupStudentsTable)
      .where(eq(groupStudentsTable.studentId, payment.studentId))
      .orderBy(desc(groupStudentsTable.joinedAt))
      .limit(1);

    if (groupLinks.length > 0) {
      const [group] = await db.select().from(groupsTable).where(eq(groupsTable.id, groupLinks[0].groupId));
      if (group) {
        isAssigned = true;
        groupName = group.name;
        schedule = group.schedule ?? null;
        recurringDays = group.recurringDays ?? null;
        sessionStartTime = group.sessionStartTime ?? null;
        sessionDurationMins = group.sessionDurationMins ?? null;
        if (group.teacherId) {
          const [teacher] = await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, group.teacherId));
          teacherName = teacher?.name ?? null;
        }
      }
    }

    // Fallback: if not assigned to a group but student has a direct teacherId, use that
    if (!teacherName && studentRecord?.teacherId) {
      const [teacher] = await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, studentRecord.teacherId));
      teacherName = teacher?.name ?? null;
    }
  } catch (_) {/* group data is optional, proceed without it */}

  res.json({
    receiptNumber: `ENR-${payment.id.toString().padStart(5, "0")}`,
    studentName: enriched.studentName,
    studentId: payment.studentId,
    parentName: enriched.parentName,
    levelName,
    groupName,
    teacherName,
    isAssigned,
    schedule,
    recurringDays,
    sessionStartTime,
    sessionDurationMins,
    amountDue,
    discount,
    netTotal,
    amountPaid,
    balance,
    status: payment.status,
    dueDate: payment.dueDate,
    paidAt: payment.paidAt?.toISOString() ?? null,
    notes: payment.notes ?? null,
    issuedAt: new Date().toISOString(),
  });
});

// ── DEBT SUMMARY ─────────────────────────────────────────────────────────────

router.get(
  "/debt-summary",
  requireAuth,
  requireAccess({ roles: ["admin", "accountant", "branch_manager"], permission: "payments" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const accessibleIds = await getAccessibleStudentIds(user);
    if (accessibleIds !== null && accessibleIds.length === 0) {
      res.json({ totalDebt: 0, students: [] });
      return;
    }

    const debtFilter = sql`(${paymentsTable.status} NOT IN ('cancelled', 'refunded')) AND (CAST(${paymentsTable.amountDue} AS REAL) - COALESCE(CAST(${paymentsTable.discount} AS REAL), 0) - CAST(${paymentsTable.amountPaid} AS REAL)) > 0`;

    // Single query: join payments → students → levels, group by student,
    // filter to only students with remaining balance > 0.
    const debtRows = await db
      .select({
        studentId: paymentsTable.studentId,
        studentName: studentsTable.name,
        levelName: levelsTable.name,
        totalDue: sql<number>`CAST(SUM(CAST(${paymentsTable.amountDue} AS REAL) - COALESCE(CAST(${paymentsTable.discount} AS REAL), 0)) AS REAL)`,
        totalPaid: sql<number>`CAST(SUM(CAST(${paymentsTable.amountPaid} AS REAL)) AS REAL)`,
        balance: sql<number>`CAST(SUM(
          CAST(${paymentsTable.amountDue} AS REAL)
          - COALESCE(CAST(${paymentsTable.discount} AS REAL), 0)
          - CAST(${paymentsTable.amountPaid} AS REAL)
        ) AS REAL)`,
        oldestDueDate: sql<string>`MIN(${paymentsTable.dueDate})`,
      })
      .from(paymentsTable)
      .innerJoin(studentsTable, eq(paymentsTable.studentId, studentsTable.id))
      .leftJoin(levelsTable, eq(studentsTable.levelId, levelsTable.id))
      .where(
        accessibleIds !== null
          ? and(debtFilter, inArray(paymentsTable.studentId, accessibleIds))
          : debtFilter,
      )
      .groupBy(paymentsTable.studentId, studentsTable.name, levelsTable.name)
      .having(
        sql`SUM(CAST(${paymentsTable.amountDue} AS REAL) - COALESCE(CAST(${paymentsTable.discount} AS REAL), 0) - CAST(${paymentsTable.amountPaid} AS REAL)) > 0`,
      )
      .orderBy(sql`MIN(${paymentsTable.dueDate})`);

  const totalDebt = roundMoney(debtRows.reduce((s, r) => s + roundMoney(r.balance), 0));

  res.json({
    totalDebt,
    students: debtRows.map((r) => ({
      studentId: r.studentId,
      studentName: r.studentName ?? "Unknown",
      levelName: r.levelName ?? null,
      amountDue: roundMoney(r.totalDue),
      amountPaid: roundMoney(r.totalPaid),
      balance: roundMoney(r.balance),
      oldestDueDate: r.oldestDueDate,
    })),
  });
});

export default router;
