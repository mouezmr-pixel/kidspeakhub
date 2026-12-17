import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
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
  customRolesTable,
  usersTable,
  sessionsTable,
  levelsTable,
  studentsTable,
  groupsTable,
  groupStudentsTable,
  paymentsTable,
  paymentTransactionsTable,
  expensesTable,
  salariesTable,
  observationsTable,
  consultationsTable,
  schoolSettingsTable,
  messagesTable,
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

  return `CREATE TABLE IF NOT EXISTS "${cfg.name}" (${cols.join(", ")})`;
}

async function resetTables(): Promise<void> {
  const client = testState.client!;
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
}

interface Batch3Seeds {
  branchA: number;
  branchB: number;
  levelId: number;
  primaryAdminId: number;
  primaryAdminToken: string;
  subAdminAId: number;
  subAdminAToken: string;
  subAdminBId: number;
  subAdminBToken: string;
  accountantAToken: string;
  accountantNullToken: string;
  receptionistAToken: string;
  branchManagerAToken: string;
  teacherAId: number;
  teacherAToken: string;
  teacherBId: number;
  teacherBToken: string;
  psyAId: number;
  psyAToken: string;
  psyBId: number;
  psyBToken: string;
  parentAId: number;
  parentAToken: string;
  parentBId: number;
  parentBToken: string;
  studentA: number;
  studentB: number;
  groupA: number;
  groupB: number;
  paymentAId: number;
  paymentBId: number;
  txBId: number;
  expenseAId: number;
  expenseBId: number;
  salaryAId: number;
  salaryBId: number;
  obsAId: number;
  obsBId: number;
  consultAId: number;
  consultBId: number;
  msgToAId: number;
}

async function seedBatch3Data(): Promise<Batch3Seeds> {
  const db = testState.db;
  const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60_000);
  const passwordHash = "$2b$10$abcdefghijklmnopqrstuv0123456789012345678901234567890";

  const [branchA] = await db.insert(branchesTable).values({ name: "Branch A", city: "Algiers" }).returning();
  const [branchB] = await db.insert(branchesTable).values({ name: "Branch B", city: "Oran" }).returning();

  const [level] = await db
    .insert(levelsTable)
    .values({ name: "Level 1", price: 8000, durationWeeks: 12, sessionsPerWeek: 2 })
    .returning();

  const [subAdminRole] = await db
    .insert(customRolesTable)
    .values({
      name: "Branch SubAdmin",
      baseTemplate: "admin",
      permissions: ["dashboard", "consultations", "inbox", "salaries", "users", "payments", "revenue", "behavioral"],
    })
    .returning();

  const makeUser = async (vals: {
    name: string;
    email: string;
    role: string;
    branchId?: number | null;
    customRoleId?: number | null;
  }) => {
    const [u] = await db
      .insert(usersTable)
      .values({
        name: vals.name,
        email: vals.email,
        passwordHash,
        role: vals.role,
        branchId: vals.branchId ?? null,
        customRoleId: vals.customRoleId ?? null,
        status: "active",
      })
      .returning();
    const token = `b3_${vals.email}`;
    await db.insert(sessionsTable).values({ userId: u.id, token, expiresAt: futureDate });
    return { user: u, token };
  };

  const primaryAdmin = await makeUser({ name: "Primary Admin", email: "b3-admin@test.dz", role: "admin", branchId: null });
  const subAdminA = await makeUser({ name: "SubAdmin A", email: "b3-subadmin-a@test.dz", role: "admin", branchId: branchA.id, customRoleId: subAdminRole.id });
  const subAdminB = await makeUser({ name: "SubAdmin B", email: "b3-subadmin-b@test.dz", role: "admin", branchId: branchB.id, customRoleId: subAdminRole.id });
  const accountantA = await makeUser({ name: "Accountant A", email: "b3-acc-a@test.dz", role: "accountant", branchId: branchA.id });
  const accountantNull = await makeUser({ name: "Accountant Null", email: "b3-acc-null@test.dz", role: "accountant", branchId: null });
  const receptionistA = await makeUser({ name: "Receptionist A", email: "b3-rec-a@test.dz", role: "receptionist", branchId: branchA.id });
  const branchManagerA = await makeUser({ name: "Manager A", email: "b3-mgr-a@test.dz", role: "branch_manager", branchId: branchA.id });
  const teacherA = await makeUser({ name: "Teacher A", email: "b3-t-a@test.dz", role: "teacher", branchId: branchA.id });
  const teacherB = await makeUser({ name: "Teacher B", email: "b3-t-b@test.dz", role: "teacher", branchId: branchB.id });
  const psyA = await makeUser({ name: "Psy A", email: "b3-psy-a@test.dz", role: "psychologist", branchId: branchA.id });
  const psyB = await makeUser({ name: "Psy B", email: "b3-psy-b@test.dz", role: "psychologist", branchId: branchB.id });
  const parentA = await makeUser({ name: "Parent A", email: "b3-p-a@test.dz", role: "parent", branchId: branchA.id });
  const parentB = await makeUser({ name: "Parent B", email: "b3-p-b@test.dz", role: "parent", branchId: branchB.id });

  await db.insert(schoolSettingsTable).values({
    id: 1,
    schoolName: "KidSpeak Academy",
    parentContactAdmin: true,
    parentContactTeacher: true,
    parentContactPsychologist: true,
    parentHideAdminName: false,
  });

  const [studentA] = await db
    .insert(studentsTable)
    .values({ name: "Student A", branchId: branchA.id, parentId: parentA.user.id, teacherId: teacherA.user.id, levelId: level.id, enrollmentDate: "2026-09-01" })
    .returning();
  const [studentB] = await db
    .insert(studentsTable)
    .values({ name: "Student B", branchId: branchB.id, parentId: parentB.user.id, teacherId: teacherB.user.id, levelId: level.id, enrollmentDate: "2026-09-01" })
    .returning();

  const [groupA] = await db
    .insert(groupsTable)
    .values({ name: "Group A", branchId: branchA.id, teacherId: teacherA.user.id, levelId: level.id })
    .returning();
  const [groupB] = await db
    .insert(groupsTable)
    .values({ name: "Group B", branchId: branchB.id, teacherId: teacherB.user.id, levelId: level.id })
    .returning();

  await db.insert(groupStudentsTable).values([
    { groupId: groupA.id, studentId: studentA.id },
    { groupId: groupB.id, studentId: studentB.id },
  ]);

  const [paymentA] = await db
    .insert(paymentsTable)
    .values({ studentId: studentA.id, levelId: level.id, amountDue: 8000, discount: 0, amountPaid: 2000, status: "partially_paid", dueDate: "2026-11-01" })
    .returning();
  const [paymentB] = await db
    .insert(paymentsTable)
    .values({ studentId: studentB.id, levelId: level.id, amountDue: 8000, discount: 0, amountPaid: 4000, status: "partially_paid", dueDate: "2026-11-01" })
    .returning();

  const [txB] = await db
    .insert(paymentTransactionsTable)
    .values({ paymentId: paymentB.id, amount: 4000, paymentMethod: "cash", transactionDate: "2026-11-01" })
    .returning();

  const [expenseA] = await db
    .insert(expensesTable)
    .values({ branchId: branchA.id, category: "rent", description: "Branch A Rent", amount: 50000, expenseDate: "2026-11-01" })
    .returning();
  const [expenseB] = await db
    .insert(expensesTable)
    .values({ branchId: branchB.id, category: "utilities", description: "Branch B Electricity", amount: 12000, expenseDate: "2026-11-01" })
    .returning();

  const [salaryA] = await db
    .insert(salariesTable)
    .values({ employeeId: teacherA.user.id, amount: 30000, period: "2026-11", paidAt: "2026-11-05" })
    .returning();
  const [salaryB] = await db
    .insert(salariesTable)
    .values({ employeeId: teacherB.user.id, amount: 35000, period: "2026-11", paidAt: "2026-11-05" })
    .returning();

  const [obsA] = await db
    .insert(observationsTable)
    .values({ studentId: studentA.id, authorId: psyA.user.id, content: "Observation A", observationType: "participation" })
    .returning();
  const [obsB] = await db
    .insert(observationsTable)
    .values({ studentId: studentB.id, authorId: psyB.user.id, content: "Observation B", observationType: "shyness" })
    .returning();

  const [consultA] = await db
    .insert(consultationsTable)
    .values({ parentId: parentA.user.id, studentId: studentA.id, type: "paid", status: "pending", parentNotes: "Consult A" })
    .returning();
  const [consultB] = await db
    .insert(consultationsTable)
    .values({ parentId: parentB.user.id, studentId: studentB.id, type: "paid", status: "pending", parentNotes: "Consult B" })
    .returning();

  const [msgToA] = await db
    .insert(messagesTable)
    .values({ fromUserId: teacherA.user.id, toUserId: parentA.user.id, subject: "Hi", content: "Private to Parent A", recipientType: "individual" })
    .returning();

  return {
    branchA: branchA.id,
    branchB: branchB.id,
    levelId: level.id,
    primaryAdminId: primaryAdmin.user.id,
    primaryAdminToken: primaryAdmin.token,
    subAdminAId: subAdminA.user.id,
    subAdminAToken: subAdminA.token,
    subAdminBId: subAdminB.user.id,
    subAdminBToken: subAdminB.token,
    accountantAToken: accountantA.token,
    accountantNullToken: accountantNull.token,
    receptionistAToken: receptionistA.token,
    branchManagerAToken: branchManagerA.token,
    teacherAId: teacherA.user.id,
    teacherAToken: teacherA.token,
    teacherBId: teacherB.user.id,
    teacherBToken: teacherB.token,
    psyAId: psyA.user.id,
    psyAToken: psyA.token,
    psyBId: psyB.user.id,
    psyBToken: psyB.token,
    parentAId: parentA.user.id,
    parentAToken: parentA.token,
    parentBId: parentB.user.id,
    parentBToken: parentB.token,
    studentA: studentA.id,
    studentB: studentB.id,
    groupA: groupA.id,
    groupB: groupB.id,
    paymentAId: paymentA.id,
    paymentBId: paymentB.id,
    txBId: txB.id,
    expenseAId: expenseA.id,
    expenseBId: expenseB.id,
    salaryAId: salaryA.id,
    salaryBId: salaryB.id,
    obsAId: obsA.id,
    obsBId: obsB.id,
    consultAId: consultA.id,
    consultBId: consultB.id,
    msgToAId: msgToA.id,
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

describe("Group E Batch 3 — Expenses, Payments, Observations, Consultations, Messages & Salary IDOR/Branch Isolation", () => {
  let ids: Batch3Seeds;

  beforeAll(async () => {
    const client = testState.client!;
    for (const exp of Object.values(dbModule)) {
      if (exp && is(exp as any, SQLiteTable)) {
        await client.execute(buildSqliteCreateTableSql(exp as SQLiteTable));
      }
    }
  });

  beforeEach(async () => {
    await resetTables();
    ids = await seedBatch3Data();
  });

  describe("1. Unauthenticated requests -> 401", () => {
    it("blocks unauthenticated requests to sensitive financial, behavioral, consultation, and messaging endpoints", async () => {
      const checks = await Promise.all([
        request(app).get("/api/expenses").set("Host", HOST_HEADER),
        request(app).get("/api/payments").set("Host", HOST_HEADER),
        request(app).get("/api/observations").set("Host", HOST_HEADER),
        request(app).get("/api/consultations").set("Host", HOST_HEADER),
        request(app).get("/api/messages/contacts").set("Host", HOST_HEADER),
        request(app).get("/api/salaries").set("Host", HOST_HEADER),
        request(app).get("/api/earnings/my").set("Host", HOST_HEADER),
        request(app).get("/api/staff-payment-requests/my").set("Host", HOST_HEADER),
      ]);
      for (const r of checks) {
        expect(r.status).toBe(401);
      }
    });
  });

  describe("2. Expenses (expenses.ts) role guards & cross-branch isolation", () => {
    it("scopes GET/PUT/DELETE expenses by branch and blocks unauthorized roles with 403", async () => {
      // Unauthorized roles
      for (const token of [ids.receptionistAToken, ids.teacherAToken, ids.psyAToken, ids.parentAToken]) {
        const res = await authGet("/api/expenses", token);
        expect(res.status).toBe(403);
      }

      // Branch A accountant sees ONLY Branch A expense
      const accList = await authGet("/api/expenses", ids.accountantAToken);
      expect(accList.status).toBe(200);
      expect(accList.body.map((e: any) => e.id)).toEqual([ids.expenseAId]);

      // Accountant with null branchId fails closed
      const nullList = await authGet("/api/expenses", ids.accountantNullToken);
      expect(nullList.status).toBe(200);
      expect(nullList.body).toEqual([]);

      const nullPost = await authMutate("post", "/api/expenses", ids.accountantNullToken).send({
        category: "rent",
        description: "No branch",
        amount: 1000,
        expenseDate: "2026-11-10",
      });
      expect(nullPost.status).toBe(403);

      // Cross-branch PUT & DELETE blocked with 404
      const crossPut = await authMutate("put", `/api/expenses/${ids.expenseBId}`, ids.accountantAToken).send({
        category: "utilities",
        description: "Hijacked B",
        amount: 999,
        expenseDate: "2026-11-10",
      });
      expect(crossPut.status).toBe(404);

      const crossDel = await authMutate("delete", `/api/expenses/${ids.expenseBId}`, ids.accountantAToken);
      expect(crossDel.status).toBe(404);

      // Primary admin sees both and can delete Branch B expense
      const adminList = await authGet("/api/expenses", ids.primaryAdminToken);
      expect(adminList.status).toBe(200);
      expect(adminList.body.length).toBe(2);

      const adminDel = await authMutate("delete", `/api/expenses/${ids.expenseBId}`, ids.primaryAdminToken);
      expect(adminDel.status).toBe(200);
    });
  });

  describe("3. Payments (payments.ts) IDOR, role restrictions & cross-branch isolation", () => {
    it("isolates payments, receipts, transactions & debt-summary by student ownership and branch", async () => {
      // Receptionist A sees only paymentA, cannot PUT invoice directly (403), can record installment on own branch (201), blocked cross-branch (404)
      const recList = await authGet("/api/payments", ids.receptionistAToken);
      expect(recList.status).toBe(200);
      expect(recList.body.map((p: any) => p.id)).toEqual([ids.paymentAId]);

      expect((await authGet(`/api/payments/${ids.paymentBId}`, ids.receptionistAToken)).status).toBe(404);
      expect((await authGet(`/api/payments/${ids.paymentBId}/receipt`, ids.receptionistAToken)).status).toBe(404);
      expect((await authGet(`/api/payments/${ids.paymentBId}/transactions`, ids.receptionistAToken)).status).toBe(404);
      expect((await authMutate("put", `/api/payments/${ids.paymentAId}`, ids.receptionistAToken).send({ discount: 500 })).status).toBe(403);
      expect(
        (
          await authMutate("post", `/api/payments/${ids.paymentAId}/transactions`, ids.receptionistAToken).send({
            amount: 500,
            paymentMethod: "cash",
            transactionDate: "2026-11-05",
          })
        ).status,
      ).toBe(201);
      expect(
        (
          await authMutate("post", `/api/payments/${ids.paymentBId}/transactions`, ids.receptionistAToken).send({
            amount: 500,
            paymentMethod: "cash",
            transactionDate: "2026-11-05",
          })
        ).status,
      ).toBe(404);

      // Parent A sees only paymentA, blocked from paymentB & txB (404), blocked from writes (403)
      const parentList = await authGet("/api/payments", ids.parentAToken);
      expect(parentList.status).toBe(200);
      expect(parentList.body.map((p: any) => p.id)).toEqual([ids.paymentAId]);

      expect((await authGet(`/api/payments/${ids.paymentBId}`, ids.parentAToken)).status).toBe(404);
      expect((await authGet(`/api/payments/${ids.paymentBId}/receipt`, ids.parentAToken)).status).toBe(404);
      expect((await authGet(`/api/transactions/${ids.txBId}/receipt`, ids.parentAToken)).status).toBe(404);
      expect((await authMutate("put", `/api/payments/${ids.paymentAId}`, ids.parentAToken).send({ discount: 100 })).status).toBe(403);

      // Accountant A blocked from Branch B student payment creation, edits, transactions & debt-summary
      const accPostCross = await authMutate("post", "/api/payments", ids.accountantAToken).send({
        studentId: ids.studentB,
        amountDue: 5000,
        amountPaid: 1000,
        status: "partially_paid",
      });
      expect(accPostCross.status).toBe(404);

      expect((await authMutate("put", `/api/payments/${ids.paymentBId}`, ids.accountantAToken).send({ discount: 100 })).status).toBe(404);
      expect((await authGet(`/api/payments/${ids.paymentBId}/edits`, ids.accountantAToken)).status).toBe(404);
      expect(
        (
          await authMutate("post", `/api/payments/${ids.paymentBId}/transactions`, ids.accountantAToken).send({
            amount: 500,
            paymentMethod: "cash",
            transactionDate: "2026-11-05",
          })
        ).status,
      ).toBe(404);
      expect((await authMutate("delete", `/api/payments/${ids.paymentBId}/transactions/${ids.txBId}`, ids.accountantAToken)).status).toBe(404);

      const debtRes = await authGet("/api/debt-summary", ids.accountantAToken);
      expect(debtRes.status).toBe(200);
      expect(debtRes.body.students.map((s: any) => s.studentId)).toEqual([ids.studentA]);
    });
  });

  describe("4. Observations (observations.ts) role guards & cross-branch IDOR", () => {
    it("restricts observations to admin/psychologist and isolates across branches", async () => {
      for (const token of [ids.teacherAToken, ids.receptionistAToken, ids.accountantAToken, ids.parentAToken]) {
        expect((await authGet("/api/observations", token)).status).toBe(403);
        expect(
          (
            await authMutate("post", "/api/observations", token).send({
              studentId: ids.studentA,
              content: "Unauthorized",
              observationType: "general",
            })
          ).status,
        ).toBe(403);
      }

      // Psy A sees only Branch A observations
      const listA = await authGet("/api/observations", ids.psyAToken);
      expect(listA.status).toBe(200);
      expect(listA.body.map((o: any) => o.id)).toEqual([ids.obsAId]);

      // Psy A blocked from Branch B student observations (GET/POST/DELETE -> 404)
      expect((await authGet(`/api/observations?studentId=${ids.studentB}`, ids.psyAToken)).status).toBe(404);
      expect(
        (
          await authMutate("post", "/api/observations", ids.psyAToken).send({
            studentId: ids.studentB,
            content: "Cross branch note",
            observationType: "fear",
          })
        ).status,
      ).toBe(404);
      expect((await authMutate("delete", `/api/observations/${ids.obsAId}`, ids.psyBToken)).status).toBe(404);

      // Psy A can create & delete on own branch
      const created = await authMutate("post", "/api/observations", ids.psyAToken).send({
        studentId: ids.studentA,
        content: "Good progress",
        observationType: "participation",
      });
      expect(created.status).toBe(201);
      expect((await authMutate("delete", `/api/observations/${created.body.id}`, ids.psyAToken)).status).toBe(200);
    });
  });

  describe("5. Consultations (consultations.ts) role guards & cross-branch isolation", () => {
    it("blocks teachers/receptionists/accountants with 403 and isolates consultations across branches & parents", async () => {
      for (const token of [ids.teacherAToken, ids.receptionistAToken, ids.accountantAToken]) {
        expect((await authGet("/api/consultations", token)).status).toBe(403);
      }

      // Parent A cannot request consultation for Student B (404) and only lists own consultation
      const parentCross = await authMutate("post", "/api/consultations", ids.parentAToken).send({
        studentId: ids.studentB,
        type: "paid",
        parentNotes: "IDOR attempt",
      });
      expect(parentCross.status).toBe(404);

      const parentList = await authGet("/api/consultations", ids.parentAToken);
      expect(parentList.status).toBe(200);
      expect(parentList.body.map((c: any) => c.id)).toEqual([ids.consultAId]);

      // SubAdmin A cannot approve or reject Branch B consultation (404)
      expect(
        (
          await authMutate("put", `/api/consultations/${ids.consultBId}/approve`, ids.subAdminAToken).send({
            price: 1500,
          })
        ).status,
      ).toBe(404);
      expect(
        (
          await authMutate("put", `/api/consultations/${ids.consultBId}/reject`, ids.subAdminAToken).send({
            adminDescription: "Cross branch",
          })
        ).status,
      ).toBe(404);
    });
  });

  describe("6. Messages (messages.ts) branch isolation & recipient scoping", () => {
    it("prevents cross-branch contact leaks across teacher, psychologist, parent, and accountant", async () => {
      const teacherContacts = await authGet("/api/messages/contacts", ids.teacherAToken);
      expect(teacherContacts.status).toBe(200);
      const tIds = teacherContacts.body.map((c: any) => c.id);
      expect(tIds).toContain(ids.parentAId);
      expect(tIds).toContain(ids.psyAId);
      expect(tIds).toContain(ids.subAdminAId);
      expect(tIds).toContain(ids.primaryAdminId);
      expect(tIds).not.toContain(ids.teacherBId);
      expect(tIds).not.toContain(ids.parentBId);
      expect(tIds).not.toContain(ids.psyBId);
      expect(tIds).not.toContain(ids.subAdminBId);

      const psyContacts = await authGet("/api/messages/contacts", ids.psyAToken);
      expect(psyContacts.status).toBe(200);
      const pIds = psyContacts.body.map((c: any) => c.id);
      expect(pIds).toContain(ids.parentAId);
      expect(pIds).not.toContain(ids.parentBId);
      expect(pIds).not.toContain(ids.teacherBId);
      expect(pIds).not.toContain(ids.subAdminBId);

      const parentContacts = await authGet("/api/messages/contacts", ids.parentAToken);
      expect(parentContacts.status).toBe(200);
      const paIds = parentContacts.body.map((c: any) => c.id);
      expect(paIds).toContain(ids.teacherAId);
      expect(paIds).toContain(ids.psyAId);
      expect(paIds).not.toContain(ids.psyBId);
      expect(paIds).not.toContain(ids.teacherBId);
      expect(paIds).not.toContain(ids.subAdminBId);

      const accContacts = await authGet("/api/messages/contacts", ids.accountantAToken);
      expect(accContacts.status).toBe(200);
      const acIds = accContacts.body.map((c: any) => c.id);
      expect(acIds).toContain(ids.subAdminAId);
      expect(acIds).toContain(ids.primaryAdminId);
      expect(acIds).not.toContain(ids.subAdminBId);
    });

    it("scopes sub-admin broadcasts to own branch and blocks cross-branch individual/group messaging", async () => {
      // SubAdmin A sending to role=teacher reaches ONLY Teacher A
      const roleMsg = await authMutate("post", "/api/messages", ids.subAdminAToken).send({
        recipientType: "role",
        role: "teacher",
        content: "Branch A teachers notice",
      });
      expect(roleMsg.status).toBe(201);
      expect(roleMsg.body.count).toBe(1);

      const sentToB = await testState.db
        .select()
        .from(messagesTable)
        .where(eq(messagesTable.toUserId, ids.teacherBId));
      expect(sentToB.length).toBe(0);

      // SubAdmin A sending all_parents reaches ONLY Parent A
      const parentsMsg = await authMutate("post", "/api/messages", ids.subAdminAToken).send({
        recipientType: "all_parents",
        content: "Branch A parents notice",
      });
      expect(parentsMsg.status).toBe(201);
      expect(parentsMsg.body.count).toBe(1);

      // Teacher A cannot message Group B (404), cannot broadcast global/all_parents (403), cannot direct-message Parent B (404)
      expect(
        (
          await authMutate("post", "/api/messages", ids.teacherAToken).send({
            recipientType: "group",
            groupId: ids.groupB,
            content: "Cross branch group",
          })
        ).status,
      ).toBe(404);
      expect(
        (
          await authMutate("post", "/api/messages", ids.teacherAToken).send({
            recipientType: "global",
            content: "Unauthorized global",
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await authMutate("post", "/api/messages", ids.teacherAToken).send({
            recipientType: "individual",
            toUserId: ids.parentBId,
            content: "Unauthorized parent B",
          })
        ).status,
      ).toBe(404);

      // Parent B cannot mark Parent A's message as read (404)
      expect((await authMutate("patch", `/api/messages/${ids.msgToAId}/read`, ids.parentBToken)).status).toBe(404);
    });
  });

  describe("7. Salary DELETE & legacy /teacher-payments cross-branch isolation", () => {
    it("isolates DELETE /salaries/:id and /teacher-payments by branch while allowing primary admin", async () => {
      // SubAdmin A cannot delete Branch B salary
      expect((await authMutate("delete", `/api/salaries/${ids.salaryBId}`, ids.subAdminAToken)).status).toBe(404);

      // Teacher/manager cannot access /teacher-payments
      expect((await authGet("/api/teacher-payments", ids.teacherAToken)).status).toBe(403);
      expect((await authGet("/api/teacher-payments", ids.branchManagerAToken)).status).toBe(403);

      // SubAdmin A GET /teacher-payments lists only Branch A and hides teacher B
      const tpList = await authGet("/api/teacher-payments", ids.subAdminAToken);
      expect(tpList.status).toBe(200);
      expect(tpList.body.map((r: any) => r.teacherId)).toEqual([ids.teacherAId]);

      const tpFilteredB = await authGet(`/api/teacher-payments?teacherId=${ids.teacherBId}`, ids.subAdminAToken);
      expect(tpFilteredB.status).toBe(200);
      expect(tpFilteredB.body).toEqual([]);

      // SubAdmin A cannot create or mutate teacher-payments for Branch B
      expect(
        (
          await authMutate("post", "/api/teacher-payments", ids.subAdminAToken).send({
            teacherId: ids.teacherBId,
            amount: 5000,
            period: "2026-11",
          })
        ).status,
      ).toBe(404);
      expect(
        (
          await authMutate("put", `/api/teacher-payments/${ids.salaryBId}`, ids.subAdminAToken).send({
            amount: 6000,
          })
        ).status,
      ).toBe(404);
      expect((await authMutate("put", `/api/teacher-payments/${ids.salaryBId}/mark-paid`, ids.subAdminAToken)).status).toBe(404);

      // Primary admin can delete Branch B salary
      expect((await authMutate("delete", `/api/salaries/${ids.salaryBId}`, ids.primaryAdminToken)).status).toBe(200);
    });
  });
});
