import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { createClient } from "@libsql/client";
import { is, eq, SQL } from "drizzle-orm";
import { SQLiteTable, getTableConfig, SQLiteSyncDialect } from "drizzle-orm/sqlite-core";

const testState = vi.hoisted(() => ({
  client: ((globalThis as any).__bunTestDb?.client ?? null) as ReturnType<typeof createClient> | null,
  db: ((globalThis as any).__bunTestDb?.db ?? null) as any,
}));

vi.mock("@workspace/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/db")>();
  const { createClient: makeClient } = await import("@libsql/client");
  const { drizzle: makeDrizzle } = await import("drizzle-orm/libsql");

  const client = makeClient({ url: "file::memory:?cache=shared" });
  const schemaOnly: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(actual)) {
    if (key !== "db" && key !== "default") {
      schemaOnly[key] = value;
    }
  }
  const db = makeDrizzle(client, { schema: schemaOnly });
  testState.client = client;
  testState.db = db;

  return {
    ...actual,
    db,
  };
});

import app from "../app";
import * as dbModule from "@workspace/db";

const {
  roundMoney,
  branchesTable,
  usersTable,
  sessionsTable,
  programsTable,
  levelsTable,
  studentsTable,
  groupsTable,
  groupStudentsTable,
  paymentsTable,
  paymentTransactionsTable,
  expensesTable,
  salariesTable,
} = dbModule;

const ORIGIN_HEADER = "http://127.0.0.1:3000";
const HOST_HEADER = "127.0.0.1:3000";

function buildSqliteCreateTableSql(tbl: SQLiteTable): string {
  const cfg = getTableConfig(tbl);
  const dialect = new SQLiteSyncDialect();
  const cols = cfg.columns.map((col) => {
    const colAny = col as any;
    if (col.primary && colAny.autoIncrement) {
      return `"${col.name}" INTEGER PRIMARY KEY AUTOINCREMENT`;
    }
    const parts = [`"${col.name}"`, col.getSQLType()];
    if (col.notNull) parts.push("NOT NULL");
    if (colAny.hasDefault && colAny.default !== undefined) {
      const def = colAny.default;
      if (def instanceof SQL) {
        parts.push(`DEFAULT ${dialect.sqlToQuery(def).sql}`);
      } else if (typeof def === "string") {
        parts.push(`DEFAULT '${def.replace(/'/g, "''")}'`);
      } else if (typeof def === "number") {
        parts.push(`DEFAULT ${def}`);
      } else if (typeof def === "boolean") {
        parts.push(`DEFAULT ${def ? 1 : 0}`);
      }
    }
    return parts.join(" ");
  });

  if (cfg.primaryKeys.length > 0) {
    const pkCols = cfg.primaryKeys[0].columns.map((c) => `"${c.name}"`).join(", ");
    cols.push(`PRIMARY KEY (${pkCols})`);
  }

  for (const fk of cfg.foreignKeys) {
    const ref = fk.reference();
    const localCols = ref.columns.map((c) => `"${c.name}"`).join(", ");
    const foreignTable = getTableConfig(ref.foreignTable).name;
    const foreignCols = ref.foreignColumns.map((c) => `"${c.name}"`).join(", ");
    let fkClause = `FOREIGN KEY (${localCols}) REFERENCES "${foreignTable}" (${foreignCols})`;
    if (fk.onDelete) fkClause += ` ON DELETE ${fk.onDelete.toUpperCase()}`;
    if (fk.onUpdate) fkClause += ` ON UPDATE ${fk.onUpdate.toUpperCase()}`;
    cols.push(fkClause);
  }

  return `CREATE TABLE IF NOT EXISTS "${cfg.name}" (${cols.join(", ")})`;
}

async function resetTables(): Promise<void> {
  const client = testState.client!;
  await client.execute("PRAGMA foreign_keys = OFF");
  for (const exp of Object.values(dbModule)) {
    if (exp && is(exp as any, SQLiteTable)) {
      const cfg = getTableConfig(exp as SQLiteTable);
      await client.execute(`DELETE FROM "${cfg.name}"`);
    }
  }
  await client.execute("PRAGMA foreign_keys = ON");
}

function authGet(url: string, token: string) {
  return request(app)
    .get(url)
    .set("Host", HOST_HEADER)
    .set("Cookie", `session_token=${token}`);
}

function authMutate(method: "post" | "put" | "patch" | "delete", url: string, token: string) {
  return request(app)
    [method](url)
    .set("Host", HOST_HEADER)
    .set("Origin", ORIGIN_HEADER)
    .set("Cookie", `session_token=${token}`);
}

interface QaSeeds {
  branchAId: number;
  branchBId: number;
  levelId: number;
  adminToken: string;
  branchMgrAToken: string;
  branchMgrBToken: string;
  accountantAToken: string;
  accountantBToken: string;
  receptionistAToken: string;
  unassignedStaffToken: string;
  teacherAId: number;
  teacherAToken: string;
  parentAId: number;
  parentAToken: string;
  parentBId: number;
  parentBToken: string;
  studentAId: number;
  studentBId: number;
  groupAId: number;
  groupA2Id: number;
}

async function seedQaData(): Promise<QaSeeds> {
  const db = testState.db;
  const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60_000);
  const passwordHash = "$2b$10$abcdefghijklmnopqrstuv0123456789012345678901234567890";

  const [branchA] = await db.insert(branchesTable).values({ name: "Algiers Central", city: "Algiers" }).returning();
  const [branchB] = await db.insert(branchesTable).values({ name: "Oran Branch", city: "Oran" }).returning();

  const [program] = await db
    .insert(programsTable)
    .values({ name: "Phonics Program", nameAr: "برنامج الصوتيات" })
    .returning();

  const [level] = await db
    .insert(levelsTable)
    .values({ name: "Starter L1", programId: program.id, price: 12000, durationWeeks: 8, sessionsPerWeek: 2 })
    .returning();

  const makeUser = async (vals: {
    name: string;
    email: string;
    role: string;
    branchId?: number | null;
    paymentType?: "per_session" | "monthly" | null;
    payPerSession?: number | null;
  }) => {
    const [u] = await db
      .insert(usersTable)
      .values({
        name: vals.name,
        email: vals.email,
        passwordHash,
        role: vals.role,
        branchId: vals.branchId ?? null,
        status: "active",
        paymentType: vals.paymentType ?? null,
        payPerSession: vals.payPerSession ?? null,
      })
      .returning();
    const token = `qa_${vals.email}`;
    await db.insert(sessionsTable).values({ userId: u.id, token, expiresAt: futureDate });
    return { user: u, token };
  };

  const admin = await makeUser({ name: "Primary Admin", email: "qa-admin@test.dz", role: "admin", branchId: null });
  const branchMgrA = await makeUser({ name: "Mgr A", email: "qa-mgra@test.dz", role: "branch_manager", branchId: branchA.id });
  const branchMgrB = await makeUser({ name: "Mgr B", email: "qa-mgrb@test.dz", role: "branch_manager", branchId: branchB.id });
  const accountantA = await makeUser({ name: "Acc A", email: "qa-acca@test.dz", role: "accountant", branchId: branchA.id });
  const accountantB = await makeUser({ name: "Acc B", email: "qa-accb@test.dz", role: "accountant", branchId: branchB.id });
  const receptionistA = await makeUser({ name: "Rec A", email: "qa-reca@test.dz", role: "receptionist", branchId: branchA.id });
  const unassignedStaff = await makeUser({ name: "Unassigned Acc", email: "qa-unassigned@test.dz", role: "accountant", branchId: null });

  const teacherA = await makeUser({
    name: "Teacher A",
    email: "qa-ta@test.dz",
    role: "teacher",
    branchId: branchA.id,
    paymentType: "per_session",
    payPerSession: 1500,
  });

  const parentA = await makeUser({ name: "Parent A", email: "qa-pa@test.dz", role: "parent", branchId: branchA.id });
  const parentB = await makeUser({ name: "Parent B", email: "qa-pb@test.dz", role: "parent", branchId: branchB.id });

  const [studentA] = await db
    .insert(studentsTable)
    .values({
      name: "Amine A",
      branchId: branchA.id,
      parentId: parentA.user.id,
      teacherId: teacherA.user.id,
      levelId: level.id,
      enrollmentDate: "2026-10-01",
    })
    .returning();

  const [studentB] = await db
    .insert(studentsTable)
    .values({
      name: "Sami B",
      branchId: branchB.id,
      parentId: parentB.user.id,
      levelId: level.id,
      enrollmentDate: "2026-10-01",
    })
    .returning();

  const [groupA] = await db
    .insert(groupsTable)
    .values({
      name: "Group Alpha",
      branchId: branchA.id,
      teacherId: teacherA.user.id,
      levelId: level.id,
      isPublic: true,
    })
    .returning();

  const [groupA2] = await db
    .insert(groupsTable)
    .values({
      name: "Support Group A",
      branchId: branchA.id,
      teacherId: teacherA.user.id,
      levelId: level.id,
    })
    .returning();

  await db.insert(groupStudentsTable).values({ groupId: groupA.id, studentId: studentA.id });

  return {
    branchAId: branchA.id,
    branchBId: branchB.id,
    levelId: level.id,
    adminToken: admin.token,
    branchMgrAToken: branchMgrA.token,
    branchMgrBToken: branchMgrB.token,
    accountantAToken: accountantA.token,
    accountantBToken: accountantB.token,
    receptionistAToken: receptionistA.token,
    unassignedStaffToken: unassignedStaff.token,
    teacherAId: teacherA.user.id,
    teacherAToken: teacherA.token,
    parentAId: parentA.user.id,
    parentAToken: parentA.token,
    parentBId: parentB.user.id,
    parentBToken: parentB.token,
    studentAId: studentA.id,
    studentBId: studentB.id,
    groupAId: groupA.id,
    groupA2Id: groupA2.id,
  };
}

describe("QA Audit — Financial Edge Cases, SQL Dialect Compatibility, and RBAC / Branch / Parent Isolation", () => {
  let ids: QaSeeds;

  beforeAll(async () => {
    const client = testState.client!;
    await client.execute("PRAGMA foreign_keys = OFF");
    for (const exp of Object.values(dbModule)) {
      if (exp && is(exp as any, SQLiteTable)) {
        await client.execute(`DROP TABLE IF EXISTS "${getTableConfig(exp as SQLiteTable).name}"`);
      }
    }
    for (const exp of Object.values(dbModule)) {
      if (exp && is(exp as any, SQLiteTable)) {
        await client.execute(buildSqliteCreateTableSql(exp as SQLiteTable));
      }
    }
    await client.execute("PRAGMA foreign_keys = ON");
  });

  afterAll(async () => {
    const client = testState.client;
    if (client) await client.execute("PRAGMA foreign_keys = OFF");
  });

  beforeEach(async () => {
    await resetTables();
    ids = await seedQaData();
  });

  describe("A. Verified RBAC, Branch Isolation & Parent Portal Isolation", () => {
    it("prevents Parent A from reading or accessing Parent B student, payments, receipts, and enrollment receipts", async () => {
      const [payB] = await testState.db
        .insert(paymentsTable)
        .values({
          studentId: ids.studentBId,
          amountDue: 12000,
          amountPaid: 6000,
          discount: 0,
          status: "partially_paid",
          dueDate: "2026-10-15",
        })
        .returning();

      const stuRes = await authGet(`/api/students/${ids.studentBId}`, ids.parentAToken);
      expect([403, 404]).toContain(stuRes.status);

      const listRes = await authGet(`/api/payments?studentId=${ids.studentBId}`, ids.parentAToken);
      expect(listRes.status).toBe(200);
      expect(listRes.body).toEqual([]);

      const receiptRes = await authGet(`/api/payments/${payB.id}/receipt`, ids.parentAToken);
      expect([403, 404]).toContain(receiptRes.status);

      const enrollReceiptRes = await authGet(`/api/students/${ids.studentBId}/enrollment-receipt`, ids.parentAToken);
      expect([403, 404]).toContain(enrollReceiptRes.status);

      const createPayRes = await authMutate("post", "/api/payments", ids.parentAToken).send({
        studentId: ids.studentAId,
        amountDue: 5000,
        amountPaid: 0,
        status: "pending",
      });
      expect(createPayRes.status).toBe(403);
    });

    it("enforces cross-branch isolation for branch_manager, receptionist and accountant", async () => {
      const [payB] = await testState.db
        .insert(paymentsTable)
        .values({
          studentId: ids.studentBId,
          amountDue: 10000,
          amountPaid: 2000,
          discount: 0,
          status: "partially_paid",
          dueDate: "2026-10-15",
        })
        .returning();

      const stuB = await authGet(`/api/students/${ids.studentBId}`, ids.branchMgrAToken);
      expect([403, 404]).toContain(stuB.status);

      const payBRes = await authGet(`/api/payments/${payB.id}/receipt`, ids.accountantAToken);
      expect([403, 404]).toContain(payBRes.status);

      const txOnB = await authMutate("post", `/api/payments/${payB.id}/transactions`, ids.accountantAToken).send({
        amount: 1000,
        transactionDate: "2026-10-20",
      });
      expect([403, 404]).toContain(txOnB.status);

      // Same-branch receptionist & branch_manager CAN record installments on Branch A
      const createdA = await authMutate("post", "/api/payments", ids.receptionistAToken).send({
        studentId: ids.studentAId,
        amountDue: 8000,
        amountPaid: 0,
        status: "pending",
      });
      expect(createdA.status).toBe(201);

      const recTxA = await authMutate("post", `/api/payments/${createdA.body.id}/transactions`, ids.receptionistAToken).send({
        amount: 2000,
        transactionDate: "2026-10-20",
      });
      expect(recTxA.status).toBe(201);

      const mgrTxA = await authMutate("post", `/api/payments/${createdA.body.id}/transactions`, ids.branchMgrAToken).send({
        amount: 3000,
        transactionDate: "2026-10-21",
      });
      expect(mgrTxA.status).toBe(201);

      // Branch B manager cannot record transaction on Branch A
      const mgrBOnA = await authMutate("post", `/api/payments/${createdA.body.id}/transactions`, ids.branchMgrBToken).send({
        amount: 500,
        transactionDate: "2026-10-22",
      });
      expect([403, 404]).toContain(mgrBOnA.status);
    });

    it("fails closed when a non-primary staff member has branchId = null", async () => {
      const studentsRes = await authGet("/api/students", ids.unassignedStaffToken);
      expect(studentsRes.status).toBe(200);
      expect(studentsRes.body).toEqual([]);

      const payRes = await authGet("/api/payments", ids.unassignedStaffToken);
      expect(payRes.status).toBe(200);
      expect(payRes.body).toEqual([]);

      const createRes = await authMutate("post", "/api/payments", ids.unassignedStaffToken).send({
        studentId: ids.studentAId,
        amountDue: 5000,
        amountPaid: 0,
        status: "pending",
      });
      expect([403, 404]).toContain(createRes.status);
    });

    it("persists all roles and staff compensation/branch fields in /api/users", async () => {
      const createTeacher = await authMutate("post", "/api/users", ids.adminToken).send({
        name: "Teacher Salma",
        email: "salma@test.dz",
        password: "Password123!",
        role: "teacher",
        branchId: ids.branchAId,
        paymentType: "per_session",
        payPerSession: 1800,
      });
      expect(createTeacher.status).toBe(201);
      expect(createTeacher.body.branchId).toBe(ids.branchAId);
      expect(createTeacher.body.paymentType).toBe("per_session");
      expect(createTeacher.body.payPerSession).toBe(1800);

      const mgrList = await authGet("/api/users?role=branch_manager", ids.adminToken);
      expect(mgrList.status).toBe(200);
      expect(mgrList.body.every((u: any) => u.role === "branch_manager")).toBe(true);
      expect(mgrList.body.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe("B. Financial Edge Cases, Ledger Integrity, Refunds & Siblings", () => {
    it("rounds floating-point amounts cleanly with roundMoney", () => {
      expect(roundMoney(0.1 + 0.2)).toBe(0.3);
      expect(roundMoney("12345.678")).toBe(12345.68);
      expect(roundMoney(-0)).toBe(0);
    });

    it("rejects 0 and negative transaction payments on POST /payments/:id/transactions", async () => {
      const created = await authMutate("post", "/api/payments", ids.accountantAToken).send({
        studentId: ids.studentAId,
        amountDue: 10000,
        amountPaid: 0,
        status: "pending",
      });
      expect(created.status).toBe(201);

      const zeroTx = await authMutate("post", `/api/payments/${created.body.id}/transactions`, ids.accountantAToken).send({
        amount: 0,
        transactionDate: "2026-10-20",
      });
      expect(zeroTx.status).toBe(400);

      const negTx = await authMutate("post", `/api/payments/${created.body.id}/transactions`, ids.accountantAToken).send({
        amount: -500,
        transactionDate: "2026-10-20",
      });
      expect(negTx.status).toBe(400);
    });

    it("persists and validates discount (0 <= discount <= amountDue) on POST /payments", async () => {
      const badDiscount = await authMutate("post", "/api/payments", ids.accountantAToken).send({
        studentId: ids.studentAId,
        amountDue: 12000,
        discount: 15000,
        amountPaid: 0,
        status: "pending",
      });
      expect(badDiscount.status).toBe(400);

      const res = await authMutate("post", "/api/payments", ids.accountantAToken).send({
        studentId: ids.studentAId,
        amountDue: 12000,
        discount: 2000,
        amountPaid: 0,
        status: "pending",
      });
      expect(res.status).toBe(201);
      expect(res.body.discount).toBe(2000);
      expect(res.body.netTotal).toBe(10000);
      expect(res.body.balance).toBe(10000);
    });

    it("preserves initial amountPaid from POST /payments in payment_transactions and accumulates subsequent installments", async () => {
      const created = await authMutate("post", "/api/payments", ids.accountantAToken).send({
        studentId: ids.studentAId,
        amountDue: 10000,
        amountPaid: 4000,
        status: "partially_paid",
      });
      expect(created.status).toBe(201);

      const txRes = await authMutate("post", `/api/payments/${created.body.id}/transactions`, ids.accountantAToken).send({
        amount: 2000,
        transactionDate: "2026-10-21",
      });
      expect(txRes.status).toBe(201);

      const fetched = await authGet(`/api/payments/${created.body.id}`, ids.accountantAToken);
      expect(fetched.body.amountPaid).toBe(6000);
      expect(fetched.body.balance).toBe(4000);
      expect(fetched.body.status).toBe("partially_paid");
    });

    it("preserves initialPaymentAmount from POST /students and accumulates subsequent installments", async () => {
      const stuRes = await authMutate("post", "/api/students", ids.adminToken).send({
        name: "Yassine Sibling",
        age: 8,
        enrollmentDate: "2026-10-01",
        behavioralFlags: [],
        branchId: ids.branchAId,
        levelId: ids.levelId,
        initialPaymentAmount: 5000,
        discount: 1000,
      });
      expect(stuRes.status).toBe(201);

      const listRes = await authGet(`/api/payments?studentId=${stuRes.body.id}`, ids.adminToken);
      expect(listRes.body.length).toBe(1);
      const pid = listRes.body[0].id;

      const txRes = await authMutate("post", `/api/payments/${pid}/transactions`, ids.accountantAToken).send({
        amount: 2000,
        transactionDate: "2026-10-22",
      });
      expect(txRes.status).toBe(201);

      const fetched = await authGet(`/api/payments/${pid}`, ids.accountantAToken);
      expect(fetched.body.amountPaid).toBe(7000);
      expect(fetched.body.netTotal).toBe(11000);
      expect(fetched.body.balance).toBe(4000);
    });

    it("backfills legacy payments with amountPaid > 0 and no payment_transactions row", async () => {
      const [legacyPayment] = await testState.db
        .insert(paymentsTable)
        .values({
          studentId: ids.studentAId,
          amountDue: 10000,
          discount: 0,
          amountPaid: 4000,
          status: "partially_paid",
          dueDate: "2026-10-01",
        })
        .returning();

      const txRes = await authMutate("post", `/api/payments/${legacyPayment.id}/transactions`, ids.accountantAToken).send({
        amount: 2500,
        transactionDate: "2026-10-10",
      });
      expect(txRes.status).toBe(201);

      const fetched = await authGet(`/api/payments/${legacyPayment.id}`, ids.accountantAToken);
      expect(fetched.body.amountPaid).toBe(6500);
      expect(fetched.body.balance).toBe(3500);
    });

    it("rejects payment exceeding remaining balance and rejects discount > amountDue (>100%)", async () => {
      const created = await authMutate("post", "/api/payments", ids.accountantAToken).send({
        studentId: ids.studentAId,
        amountDue: 5000,
        amountPaid: 0,
        status: "pending",
      });
      expect(created.status).toBe(201);

      const overTx = await authMutate("post", `/api/payments/${created.body.id}/transactions`, ids.accountantAToken).send({
        amount: 8000,
        transactionDate: "2026-10-20",
      });
      expect(overTx.status).toBe(400);

      const badDiscount = await authMutate("post", `/api/payments/${created.body.id}/transactions`, ids.accountantAToken).send({
        amount: 100,
        discount: 15000,
        transactionDate: "2026-10-20",
      });
      expect(badDiscount.status).toBe(400);
    });

    it("blocks deleting paid invoices (409) and handles partial/full refund & cancel with reversal transactions", async () => {
      const unpaid = await authMutate("post", "/api/payments", ids.accountantAToken).send({
        studentId: ids.studentAId,
        amountDue: 4000,
        amountPaid: 0,
        status: "pending",
      });
      expect(unpaid.status).toBe(201);

      const cancelUnpaid = await authMutate("post", `/api/payments/${unpaid.body.id}/refund`, ids.accountantAToken).send({
        reason: "Student withdrew before start",
      });
      expect(cancelUnpaid.status).toBe(200);
      expect(cancelUnpaid.body.payment.status).toBe("cancelled");

      const deletable = await authMutate("post", "/api/payments", ids.accountantAToken).send({
        studentId: ids.studentAId,
        amountDue: 3000,
        amountPaid: 0,
        status: "pending",
      });
      const delEmpty = await authMutate("delete", `/api/payments/${deletable.body.id}`, ids.accountantAToken);
      expect(delEmpty.status).toBe(200);

      const paidInv = await authMutate("post", "/api/payments", ids.accountantAToken).send({
        studentId: ids.studentAId,
        amountDue: 8000,
        amountPaid: 6000,
        status: "partially_paid",
      });
      expect(paidInv.status).toBe(201);

      // Cannot delete invoice with recorded payments
      const blockedDel = await authMutate("delete", `/api/payments/${paidInv.body.id}`, ids.accountantAToken);
      expect(blockedDel.status).toBe(409);

      // Cannot refund more than paid
      const overRefund = await authMutate("post", `/api/payments/${paidInv.body.id}/refund`, ids.accountantAToken).send({
        amount: 7000,
      });
      expect(overRefund.status).toBe(400);

      // Partial refund of 2500 -> amountPaid becomes 3500, status partially_paid
      const partialRefund = await authMutate("post", `/api/payments/${paidInv.body.id}/refund`, ids.accountantAToken).send({
        amount: 2500,
        reason: "Schedule conflict adjustment",
        transactionDate: "2026-10-25",
      });
      expect(partialRefund.status).toBe(200);
      expect(partialRefund.body.payment.amountPaid).toBe(3500);
      expect(partialRefund.body.payment.status).toBe("partially_paid");
      expect(partialRefund.body.refundTransaction.amount).toBe(-2500);

      // Full remaining refund -> amountPaid becomes 0, status refunded
      const fullRefund = await authMutate("post", `/api/payments/${paidInv.body.id}/refund`, ids.accountantAToken).send({
        reason: "Full withdrawal",
        transactionDate: "2026-10-26",
      });
      expect(fullRefund.status).toBe(200);
      expect(fullRefund.body.payment.amountPaid).toBe(0);
      expect(fullRefund.body.payment.status).toBe("refunded");
    });

    it("deducts discount in GET /dashboard/pending-payments and counts month-end UTC+1 transactions accurately", async () => {
      const inv = await authMutate("post", "/api/payments", ids.accountantAToken).send({
        studentId: ids.studentAId,
        amountDue: 10000,
        discount: 2000,
        amountPaid: 0,
        status: "pending",
        dueDate: "2026-12-15",
      });
      expect(inv.status).toBe(201);

      const tx = await authMutate("post", `/api/payments/${inv.body.id}/transactions`, ids.accountantAToken).send({
        amount: 3000,
        transactionDate: "2026-12-31",
      });
      expect(tx.status).toBe(201);

      const pendingRes = await authGet("/api/dashboard/pending-payments", ids.adminToken);
      expect(pendingRes.status).toBe(200);
      expect(pendingRes.body.length).toBe(1);
      expect(pendingRes.body[0].balance).toBe(5000);

      const revRes = await authGet("/api/dashboard/revenue?month=2026-12", ids.adminToken);
      expect(revRes.status).toBe(200);
      expect(revRes.body.totalCollected).toBe(3000);
    });

    it("blocks deleting salary-linked expense (409) and validates positive amounts on templates & levels", async () => {
      const [sal] = await testState.db
        .insert(salariesTable)
        .values({
          employeeId: ids.teacherAId,
          amount: 15000,
          period: "2026-10",
          paidAt: "2026-10-25",
        })
        .returning();
      const [exp] = await testState.db
        .insert(expensesTable)
        .values({
          description: "Teacher Salary",
          category: "salaries",
          amount: 15000,
          expenseDate: "2026-10-25",
          branchId: ids.branchAId,
          salaryId: sal.id,
        })
        .returning();

      const delRes = await authMutate("delete", `/api/expenses/${exp.id}`, ids.adminToken);
      expect(delRes.status).toBe(409);

      const zeroTpl = await authMutate("post", "/api/expense-templates", ids.adminToken).send({
        name: "Free Rent",
        category: "rent",
        defaultAmount: 0,
      });
      expect(zeroTpl.status).toBe(400);

      const negLevel = await authMutate("put", `/api/levels/${ids.levelId}`, ids.adminToken).send({
        price: -1000,
      });
      expect(negLevel.status).toBe(400);
    });

    it("preserves teacherId when Admin logs attendance and keeps multi-group enrollment intact", async () => {
      // Enroll studentA into groupA2 without wiping groupA membership
      const addG2 = await authMutate("post", `/api/groups/${ids.groupA2Id}/students`, ids.adminToken).send({
        studentId: ids.studentAId,
      });
      expect(addG2.status).toBe(201);

      const memberships = await testState.db
        .select()
        .from(groupStudentsTable)
        .where(eq(groupStudentsTable.studentId, ids.studentAId));
      expect(memberships.length).toBe(2);

      // Re-adding to same group returns 409
      const dupAdd = await authMutate("post", `/api/groups/${ids.groupA2Id}/students`, ids.adminToken).send({
        studentId: ids.studentAId,
      });
      expect(dupAdd.status).toBe(409);

      // Admin logs attendance -> group's teacher earns per-session pay
      const sessRes = await authMutate("post", `/api/groups/${ids.groupAId}/sessions`, ids.adminToken).send({
        sessionDate: "2026-10-20",
        lessonTitle: "Lesson 1",
        attendance: [{ studentId: ids.studentAId, status: "present" }],
      });
      expect(sessRes.status).toBe(201);

      const earningsRes = await authGet("/api/earnings/my?month=2026-10", ids.teacherAToken);
      expect(earningsRes.status).toBe(200);
      expect(earningsRes.body.totalEarned).toBe(1500);
    });

    it("auto-links siblings sharing the same guardian phone to the existing parent account", async () => {
      const child1 = await authMutate("post", "/api/students", ids.adminToken).send({
        name: "Sibling One",
        age: 7,
        enrollmentDate: "2026-10-01",
        behavioralFlags: [],
        branchId: ids.branchAId,
        guardianName: "Mom Amira",
        guardianPhone: "0550998877",
        createParentAccount: true,
        parentPassword: "Password123!",
      });
      expect(child1.status).toBe(201);
      expect(child1.body.parentId).toBeGreaterThan(0);

      const child2 = await authMutate("post", "/api/students", ids.adminToken).send({
        name: "Sibling Two",
        age: 9,
        enrollmentDate: "2026-10-01",
        behavioralFlags: [],
        branchId: ids.branchAId,
        guardianName: "Mom Amira",
        guardianPhone: "0550998877",
        createParentAccount: true,
        parentPassword: "Password123!",
      });
      expect(child2.status).toBe(201);
      expect(child2.body.parentId).toBe(child1.body.parentId);
    });
  });

  describe("C. SQLite vs PostgreSQL Dialect Compatibility", () => {
    it("executes GET /api/dashboard/admin and GET /api/public/levels cleanly on SQLite and returns valid timestamp years", async () => {
      const dashRes = await authGet("/api/dashboard/admin", ids.adminToken);
      expect(dashRes.status).toBe(200);

      const pubRes = await request(app).get("/api/public/levels").set("Host", HOST_HEADER);
      expect(pubRes.status).toBe(200);
      expect(pubRes.body.length).toBeGreaterThanOrEqual(1);

      const stuRes = await authGet(`/api/students/${ids.studentAId}`, ids.adminToken);
      expect(stuRes.status).toBe(200);
      const createdYear = new Date(stuRes.body.createdAt).getUTCFullYear();
      expect(createdYear).toBeGreaterThanOrEqual(2024);
      expect(createdYear).toBeLessThan(2100);
    });
  });
});
