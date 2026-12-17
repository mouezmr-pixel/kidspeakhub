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

  const client = makeClient({ url: ":memory:" });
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
  branchesTable,
  usersTable,
  sessionsTable,
  levelsTable,
  studentsTable,
  groupsTable,
  classSessionsTable,
  adhocSessionsTable,
  paymentsTable,
  paymentEditsTable,
  expensesTable,
  salariesTable,
  staffPaymentRequestsTable,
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
  const tables: SQLiteTable[] = [];
  for (const exp of Object.values(dbModule)) {
    if (exp && is(exp as any, SQLiteTable)) {
      tables.push(exp as SQLiteTable);
    }
  }
  for (const tbl of tables) {
    const cfg = getTableConfig(tbl);
    await client.execute(`DELETE FROM "${cfg.name}"`);
  }
  await client.execute("PRAGMA foreign_keys = ON");
}

interface FinSeeds {
  branchId: number;
  levelId: number;
  adminId: number;
  adminToken: string;
  accountantToken: string;
  teacherPerSessionId: number;
  teacherPerSessionToken: string;
  teacherMonthlyId: number;
  teacherMonthlyToken: string;
  psyPerSessionId: number;
  psyPerSessionToken: string;
  studentId: number;
  groupId: number;
}

async function seedFinancialData(): Promise<FinSeeds> {
  const db = testState.db;
  const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60_000);
  const passwordHash = "$2b$10$abcdefghijklmnopqrstuv0123456789012345678901234567890";

  const [branch] = await db.insert(branchesTable).values({ name: "Main Branch", city: "Algiers" }).returning();
  const [level] = await db
    .insert(levelsTable)
    .values({ name: "Phonics 1", price: 10000, durationWeeks: 12, sessionsPerWeek: 2 })
    .returning();

  const makeUser = async (vals: {
    name: string;
    email: string;
    role: string;
    branchId?: number | null;
    paymentType?: "per_session" | "monthly" | null;
    payPerSession?: number | null;
    monthlySalary?: number | null;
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
        monthlySalary: vals.monthlySalary ?? null,
      })
      .returning();
    const token = `fin_${vals.email}`;
    await db.insert(sessionsTable).values({ userId: u.id, token, expiresAt: futureDate });
    return { user: u, token };
  };

  const admin = await makeUser({ name: "Primary Admin", email: "fin-admin@test.dz", role: "admin", branchId: null });
  const accountant = await makeUser({ name: "Accountant", email: "fin-acc@test.dz", role: "accountant", branchId: branch.id });
  const teacherPerSession = await makeUser({
    name: "Teacher PerSession",
    email: "fin-tps@test.dz",
    role: "teacher",
    branchId: branch.id,
    paymentType: "per_session",
    payPerSession: 1500,
  });
  const teacherMonthly = await makeUser({
    name: "Teacher Monthly",
    email: "fin-tm@test.dz",
    role: "teacher",
    branchId: branch.id,
    paymentType: "monthly",
    monthlySalary: 45000,
  });
  const psyPerSession = await makeUser({
    name: "Psy PerSession",
    email: "fin-psy@test.dz",
    role: "psychologist",
    branchId: branch.id,
    paymentType: "per_session",
    payPerSession: 2000,
  });
  const parent = await makeUser({ name: "Parent", email: "fin-parent@test.dz", role: "parent", branchId: branch.id });

  const [student] = await db
    .insert(studentsTable)
    .values({
      name: "Yasmine",
      branchId: branch.id,
      parentId: parent.user.id,
      teacherId: teacherPerSession.user.id,
      levelId: level.id,
      enrollmentDate: "2026-09-01",
    })
    .returning();

  const [group] = await db
    .insert(groupsTable)
    .values({ name: "Group 1", branchId: branch.id, teacherId: teacherPerSession.user.id, levelId: level.id })
    .returning();

  return {
    branchId: branch.id,
    levelId: level.id,
    adminId: admin.user.id,
    adminToken: admin.token,
    accountantToken: accountant.token,
    teacherPerSessionId: teacherPerSession.user.id,
    teacherPerSessionToken: teacherPerSession.token,
    teacherMonthlyId: teacherMonthly.user.id,
    teacherMonthlyToken: teacherMonthly.token,
    psyPerSessionId: psyPerSession.user.id,
    psyPerSessionToken: psyPerSession.token,
    studentId: student.id,
    groupId: group.id,
  };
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

describe("Financial Integrity — Payments, Discounts, Transactions, Expenses, Salaries, Requests & Earnings", () => {
  let ids: FinSeeds;

  beforeAll(async () => {
    const client = testState.client!;
    await client.execute("PRAGMA foreign_keys = OFF");
    for (const exp of Object.values(dbModule)) {
      if (exp && is(exp as any, SQLiteTable)) {
        const tbl = exp as SQLiteTable;
        await client.execute(`DROP TABLE IF EXISTS "${getTableConfig(tbl).name}"`);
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
    if (client) {
      await client.execute("PRAGMA foreign_keys = OFF");
    }
  });

  beforeEach(async () => {
    await resetTables();
    ids = await seedFinancialData();
  });

  describe("1. Payments & Discounts arithmetic + negative/zero guards", () => {
    it("rejects negative/zero amountDue and negative amountPaid on POST & PUT /payments", async () => {
      const badPosts = await Promise.all([
        authMutate("post", "/api/payments", ids.accountantToken).send({
          studentId: ids.studentId,
          amountDue: 0,
          amountPaid: 0,
          status: "pending",
        }),
        authMutate("post", "/api/payments", ids.accountantToken).send({
          studentId: ids.studentId,
          amountDue: -500,
          amountPaid: 0,
          status: "pending",
        }),
        authMutate("post", "/api/payments", ids.accountantToken).send({
          studentId: ids.studentId,
          amountDue: 5000,
          amountPaid: -100,
          status: "pending",
        }),
      ]);
      for (const r of badPosts) expect(r.status).toBe(400);

      const created = await authMutate("post", "/api/payments", ids.accountantToken).send({
        studentId: ids.studentId,
        amountDue: 5000,
        amountPaid: 0,
        status: "pending",
      });
      expect(created.status).toBe(201);
      const pid = created.body.id;

      const badPuts = await Promise.all([
        authMutate("put", `/api/payments/${pid}`, ids.accountantToken).send({ amountDue: 0 }),
        authMutate("put", `/api/payments/${pid}`, ids.accountantToken).send({ amountDue: -100 }),
        authMutate("put", `/api/payments/${pid}`, ids.accountantToken).send({ amountPaid: -50 }),
        authMutate("put", `/api/payments/${pid}`, ids.accountantToken).send({ discount: -10 }),
      ]);
      for (const r of badPuts) expect(r.status).toBe(400);
    });

    it("auto-computes status, netTotal, balance & audit log accurately across discounts and transactions", async () => {
      // Create unpaid payment of 10,000 DZD
      const created = await authMutate("post", "/api/payments", ids.accountantToken).send({
        studentId: ids.studentId,
        levelId: ids.levelId,
        amountDue: 10000,
        amountPaid: 0,
        status: "paid", // deliberately inconsistent; server must auto-set to pending
      });
      expect(created.status).toBe(201);
      expect(created.body.status).toBe("pending");
      expect(created.body.netTotal).toBe(10000);
      expect(created.body.balance).toBe(10000);
      const pid = created.body.id;

      // Reject invalid transactions
      expect(
        (
          await authMutate("post", `/api/payments/${pid}/transactions`, ids.accountantToken).send({
            amount: 0,
            transactionDate: "2026-11-01",
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await authMutate("post", `/api/payments/${pid}/transactions`, ids.accountantToken).send({
            amount: -300,
            transactionDate: "2026-11-01",
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await authMutate("post", `/api/payments/${pid}/transactions`, ids.accountantToken).send({
            amount: 3000,
            transactionDate: "2026-11-01",
            discount: -50,
          })
        ).status,
      ).toBe(400);

      // Add 1st partial transaction of 3,500
      const tx1 = await authMutate("post", `/api/payments/${pid}/transactions`, ids.accountantToken).send({
        amount: 3500,
        paymentMethod: "cash",
        transactionDate: "2026-11-02",
      });
      expect(tx1.status).toBe(201);

      let fetched = await authGet(`/api/payments/${pid}`, ids.accountantToken);
      expect(fetched.body.amountPaid).toBe(3500);
      expect(fetched.body.balance).toBe(6500);
      expect(fetched.body.status).toBe("partially_paid");

      // Add 2nd transaction of 4,500 with 2,000 discount -> netTotal = 8,000, amountPaid = 8,000 -> paid!
      const tx2 = await authMutate("post", `/api/payments/${pid}/transactions`, ids.accountantToken).send({
        amount: 4500,
        paymentMethod: "bank_transfer",
        transactionDate: "2026-11-03",
        discount: 2000,
      });
      expect(tx2.status).toBe(201);

      fetched = await authGet(`/api/payments/${pid}`, ids.accountantToken);
      expect(fetched.body.discount).toBe(2000);
      expect(fetched.body.netTotal).toBe(8000);
      expect(fetched.body.amountPaid).toBe(8000);
      expect(fetched.body.balance).toBe(0);
      expect(fetched.body.status).toBe("paid");
      expect(fetched.body.paidAt).toBeTruthy();

      // Delete tx2 -> reverts amountPaid to 3,500, status to partially_paid, balance to 4,500
      const delTx2 = await authMutate("delete", `/api/payments/${pid}/transactions/${tx2.body.id}`, ids.accountantToken);
      expect(delTx2.status).toBe(200);

      fetched = await authGet(`/api/payments/${pid}`, ids.accountantToken);
      expect(fetched.body.amountPaid).toBe(3500);
      expect(fetched.body.balance).toBe(4500);
      expect(fetched.body.status).toBe("partially_paid");

      // Excessive discount (> amountDue) is strictly rejected with 400
      const overDiscount = await authMutate("put", `/api/payments/${pid}`, ids.accountantToken).send({
        discount: 15000,
      });
      expect(overDiscount.status).toBe(400);

      // Valid discount bringing netTotal down to amountPaid (10,000 - 6,500 = 3,500) marks invoice paid with 0 balance everywhere
      const validDiscount = await authMutate("put", `/api/payments/${pid}`, ids.accountantToken).send({
        discount: 6500,
      });
      expect(validDiscount.status).toBe(200);
      expect(validDiscount.body.netTotal).toBe(3500);
      expect(validDiscount.body.balance).toBe(0);
      expect(validDiscount.body.status).toBe("paid");

      const receipt = await authGet(`/api/payments/${pid}/receipt`, ids.accountantToken);
      expect(receipt.status).toBe(200);
      expect(receipt.body.netTotal).toBe(3500);
      expect(receipt.body.balance).toBe(0);

      // Verify audit trail recorded updates & transactions
      const edits = await testState.db
        .select()
        .from(paymentEditsTable)
        .where(eq(paymentEditsTable.paymentId, pid));
      expect(edits.length).toBe(4);
    });
  });

  describe("2. Expenses input validation", () => {
    it("rejects zero, negative amounts, blank descriptions, and invalid categories on POST & PUT /expenses", async () => {
      const badPosts = await Promise.all([
        authMutate("post", "/api/expenses", ids.accountantToken).send({
          category: "rent",
          description: "Zero expense",
          amount: 0,
          expenseDate: "2026-11-01",
        }),
        authMutate("post", "/api/expenses", ids.accountantToken).send({
          category: "rent",
          description: "Negative expense",
          amount: -250,
          expenseDate: "2026-11-01",
        }),
        authMutate("post", "/api/expenses", ids.accountantToken).send({
          category: "rent",
          description: "   ",
          amount: 250,
          expenseDate: "2026-11-01",
        }),
        authMutate("post", "/api/expenses", ids.accountantToken).send({
          category: "invalid_cat",
          description: "Bad category",
          amount: 250,
          expenseDate: "2026-11-01",
        }),
      ]);
      for (const r of badPosts) expect(r.status).toBe(400);

      const valid = await authMutate("post", "/api/expenses", ids.accountantToken).send({
        category: "materials",
        description: "Books",
        amount: 4000,
        expenseDate: "2026-11-01",
      });
      expect(valid.status).toBe(201);

      const badPut = await authMutate("put", `/api/expenses/${valid.body.id}`, ids.accountantToken).send({
        category: "materials",
        description: "Books",
        amount: -10,
        expenseDate: "2026-11-01",
      });
      expect(badPut.status).toBe(400);
    });
  });

  describe("3. Salaries, profit-share validation & expense ledger cascade", () => {
    it("rejects non-positive amounts and out-of-range profitSharePercent, and cascades expense creation/deletion", async () => {
      const badSalaries = await Promise.all([
        authMutate("post", "/api/salaries", ids.adminToken).send({
          employeeId: ids.teacherMonthlyId,
          amount: 0,
          period: "2026-11",
          paidAt: "2026-11-05",
        }),
        authMutate("post", "/api/salaries", ids.adminToken).send({
          employeeId: ids.teacherMonthlyId,
          amount: -5000,
          period: "2026-11",
          paidAt: "2026-11-05",
        }),
        authMutate("post", "/api/salaries", ids.adminToken).send({
          employeeId: ids.teacherMonthlyId,
          amount: 45000,
          period: "2026-11",
          paidAt: "2026-11-05",
          profitSharePercent: -5,
        }),
        authMutate("post", "/api/salaries", ids.adminToken).send({
          employeeId: ids.teacherMonthlyId,
          amount: 45000,
          period: "2026-11",
          paidAt: "2026-11-05",
          profitSharePercent: 120,
        }),
      ]);
      for (const r of badSalaries) expect(r.status).toBe(400);

      const okSal = await authMutate("post", "/api/salaries", ids.adminToken).send({
        employeeId: ids.teacherMonthlyId,
        amount: 45000,
        period: "2026-11",
        paidAt: "2026-11-05",
        profitSharePercent: 10,
      });
      expect(okSal.status).toBe(201);
      const salId = okSal.body.id;

      // Linked expense created automatically
      const linkedExpensesBefore = await testState.db
        .select()
        .from(expensesTable)
        .where(eq(expensesTable.salaryId, salId));
      expect(linkedExpensesBefore.length).toBe(1);
      expect(linkedExpensesBefore[0].amount).toBe(45000);
      expect(linkedExpensesBefore[0].branchId).toBe(ids.branchId);

      // Deleting salary cascades to expense
      const delRes = await authMutate("delete", `/api/salaries/${salId}`, ids.adminToken);
      expect(delRes.status).toBe(200);

      const linkedExpensesAfter = await testState.db
        .select()
        .from(expensesTable)
        .where(eq(expensesTable.salaryId, salId));
      expect(linkedExpensesAfter.length).toBe(0);
    });

    it("computes admin profit-share summary accurately from current-month revenue minus expenses", async () => {
      const now = new Date();
      const todayIso = now.toISOString().split("T")[0];

      // Revenue: 100,000 paid this month
      await testState.db.insert(paymentsTable).values({
        studentId: ids.studentId,
        levelId: ids.levelId,
        amountDue: 100000,
        amountPaid: 100000,
        status: "paid",
        dueDate: todayIso,
        paidAt: now,
      });

      // Manual expense: 20,000 this month
      await testState.db.insert(expensesTable).values({
        branchId: ids.branchId,
        category: "rent",
        description: "Rent",
        amount: 20000,
        expenseDate: todayIso,
      });

      // Admin salary: 30,000 + 25% profit share (which also creates a 30,000 expense!)
      // So totalExpenses = 20,000 + 30,000 = 50,000; netRevenue = 100,000 - 50,000 = 50,000
      // profitShareAmount = 25% of 50,000 = 12,500; totalEarnings = 30,000 + 12,500 = 42,500
      const salRes = await authMutate("post", "/api/salaries", ids.adminToken).send({
        employeeId: ids.adminId,
        amount: 30000,
        period: "Current",
        paidAt: todayIso,
        profitSharePercent: 25,
      });
      expect(salRes.status).toBe(201);

      const summaryRes = await authGet("/api/salaries/admin-summary", ids.adminToken);
      expect(summaryRes.status).toBe(200);
      expect(summaryRes.body.baseSalary).toBe(30000);
      expect(summaryRes.body.netRevenue).toBe(50000);
      expect(summaryRes.body.profitSharePercent).toBe(25);
      expect(summaryRes.body.profitShareAmount).toBe(12500);
      expect(summaryRes.body.totalEarnings).toBe(42500);
    });
  });

  describe("4. Staff Payment Requests status transitions & atomicity", () => {
    it("prevents illegal state transitions and creates salary + expense atomically on approval", async () => {
      // Invalid submission amounts/types
      expect(
        (
          await authMutate("post", "/api/staff-payment-requests", ids.teacherPerSessionToken).send({
            type: "payment_request",
            amount: 0,
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await authMutate("post", "/api/staff-payment-requests", ids.teacherPerSessionToken).send({
            type: "bonus_expense",
            amount: -100,
            category: "materials",
          })
        ).status,
      ).toBe(400);

      // Submit two valid requests
      const req1 = await authMutate("post", "/api/staff-payment-requests", ids.teacherPerSessionToken).send({
        type: "bonus_expense",
        amount: 3500,
        category: "materials",
        reason: "Whiteboard markers",
      });
      expect(req1.status).toBe(201);
      const req1Id = req1.body.id;

      const req2 = await authMutate("post", "/api/staff-payment-requests", ids.teacherPerSessionToken).send({
        type: "payment_request",
        amount: 5000,
        reason: "Advance",
      });
      expect(req2.status).toBe(201);
      const req2Id = req2.body.id;

      // Cannot confirm receipt while pending -> 409
      expect(
        (await authMutate("put", `/api/staff-payment-requests/${req1Id}/confirm-receipt`, ids.teacherPerSessionToken)).status,
      ).toBe(409);

      // Approve req1 -> creates salary & expense, sets referenceNumber
      const approveRes = await authMutate("put", `/api/staff-payment-requests/${req1Id}/approve`, ids.adminToken).send({
        period: "2026-11",
        adminComment: "Approved",
      });
      expect(approveRes.status).toBe(200);
      expect(approveRes.body.status).toBe("approved");
      expect(approveRes.body.referenceNumber).toMatch(/^REF-/);
      expect(approveRes.body.linkedPaymentId).toBeGreaterThan(0);

      const [salRow] = await testState.db
        .select()
        .from(salariesTable)
        .where(eq(salariesTable.id, approveRes.body.linkedPaymentId));
      expect(salRow?.amount).toBe(3500);

      const [expRow] = await testState.db
        .select()
        .from(expensesTable)
        .where(eq(expensesTable.staffPaymentRequestId, req1Id));
      expect(expRow?.amount).toBe(3500);
      expect(expRow?.category).toBe("materials");

      // Re-approving or rejecting an approved request -> 409
      expect((await authMutate("put", `/api/staff-payment-requests/${req1Id}/approve`, ids.adminToken).send({})).status).toBe(409);
      expect((await authMutate("put", `/api/staff-payment-requests/${req1Id}/reject`, ids.adminToken).send({})).status).toBe(409);

      // Confirm receipt succeeds once, second time -> 409
      expect(
        (await authMutate("put", `/api/staff-payment-requests/${req1Id}/confirm-receipt`, ids.teacherPerSessionToken)).status,
      ).toBe(200);
      expect(
        (await authMutate("put", `/api/staff-payment-requests/${req1Id}/confirm-receipt`, ids.teacherPerSessionToken)).status,
      ).toBe(409);

      // Reject req2 -> no salary/expense created; cannot re-reject or approve -> 409
      const rejRes = await authMutate("put", `/api/staff-payment-requests/${req2Id}/reject`, ids.adminToken).send({
        adminComment: "Budget hold",
      });
      expect(rejRes.status).toBe(200);
      expect(rejRes.body.status).toBe("rejected");
      expect(
        (await testState.db.select().from(expensesTable).where(eq(expensesTable.staffPaymentRequestId, req2Id))).length,
      ).toBe(0);
      expect((await authMutate("put", `/api/staff-payment-requests/${req2Id}/approve`, ids.adminToken).send({})).status).toBe(409);
      expect((await authMutate("put", `/api/staff-payment-requests/${req2Id}/reject`, ids.adminToken).send({})).status).toBe(409);
    });
  });

  describe("5. Earnings arithmetic (per_session vs monthly & psychologist sessions)", () => {
    it("computes totalEarned, totalPaid, totalPending, and balance accurately for per_session and monthly staff", async () => {
      // Seed 2 completed + 1 planned session for teacherPerSession (payPerSession = 1500)
      // Only non-planned sessions should count -> 2 * 1500 = 3000
      await testState.db.insert(classSessionsTable).values([
        { groupId: ids.groupId, teacherId: ids.teacherPerSessionId, sessionDate: "2026-11-01", status: "completed" },
        { groupId: ids.groupId, teacherId: ids.teacherPerSessionId, sessionDate: "2026-11-03", status: "scheduled" },
        { groupId: ids.groupId, teacherId: ids.teacherPerSessionId, sessionDate: "2026-11-10", status: "planned" },
      ]);

      // Pay 1000 salary and submit 500 pending request
      await testState.db.insert(salariesTable).values({
        employeeId: ids.teacherPerSessionId,
        amount: 1000,
        period: "2026-11",
        paidAt: "2026-11-05",
      });
      await testState.db.insert(staffPaymentRequestsTable).values({
        staffId: ids.teacherPerSessionId,
        type: "payment_request",
        amount: 500,
        status: "pending",
      });

      const tEarn = await authGet("/api/earnings/my", ids.teacherPerSessionToken);
      expect(tEarn.status).toBe(200);
      expect(tEarn.body.earnedMode).toBe("per_session");
      expect(tEarn.body.sessionCount).toBe(2);
      expect(tEarn.body.totalEarned).toBe(3000);
      expect(tEarn.body.totalPaid).toBe(1000);
      expect(tEarn.body.totalPending).toBe(500);
      expect(tEarn.body.balance).toBe(2000);

      // Psychologist per_session: 1 intervention classSession + 2 adhocSessions = 3 * 2000 = 6000
      await testState.db.insert(classSessionsTable).values({
        groupId: ids.groupId,
        teacherId: ids.teacherPerSessionId,
        psychologistId: ids.psyPerSessionId,
        sessionDate: "2026-11-04",
        status: "completed",
        sessionKind: "intervention",
      });
      await testState.db.insert(adhocSessionsTable).values([
        { psychologistId: ids.psyPerSessionId, studentId: ids.studentId, sessionDate: "2026-11-06", durationMinutes: 45, title: "A1" },
        { psychologistId: ids.psyPerSessionId, studentId: ids.studentId, sessionDate: "2026-11-07", durationMinutes: 45, title: "A2" },
      ]);

      const pEarn = await authGet("/api/earnings/my", ids.psyPerSessionToken);
      expect(pEarn.status).toBe(200);
      expect(pEarn.body.sessionCount).toBe(3);
      expect(pEarn.body.totalEarned).toBe(6000);
      expect(pEarn.body.balance).toBe(6000);

      // Monthly teacher: monthlySalary = 45000, paid 20000 -> balance 25000
      await testState.db.insert(salariesTable).values({
        employeeId: ids.teacherMonthlyId,
        amount: 20000,
        period: "2026-11",
        paidAt: "2026-11-05",
      });
      const mEarn = await authGet("/api/earnings/my", ids.teacherMonthlyToken);
      expect(mEarn.status).toBe(200);
      expect(mEarn.body.earnedMode).toBe("monthly");
      expect(mEarn.body.totalEarned).toBe(45000);
      expect(mEarn.body.totalPaid).toBe(20000);
      expect(mEarn.body.balance).toBe(25000);
    });
  });
});
