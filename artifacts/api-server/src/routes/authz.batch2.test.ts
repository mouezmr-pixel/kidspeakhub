import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { createClient } from "@libsql/client";
import { is, SQL } from "drizzle-orm";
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
  classSessionsTable,
  adhocSessionsTable,
  salariesTable,
  staffPaymentRequestsTable,
  schoolSettingsTable,
  eventsTable,
  eventInvitationsTable,
  ideasTable,
  schoolNewsTable,
  programsTable,
  campaignsTable,
  leadsTable,
  campaignExpensesTable,
  marketingEnrollmentRequestsTable,
  registrationRequestsTable,
  paymentsTable,
  cmsSettings,
  customPages,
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

interface Batch2Seeds {
  branchA: number;
  branchB: number;
  levelId: number;
  primaryAdminToken: string;
  subAdminAToken: string;
  subAdminNullToken: string;
  branchManagerAToken: string;
  accountantAToken: string;
  receptionistAToken: string;
  receptionistNullToken: string;
  teacherAId: number;
  teacherAToken: string;
  teacherBId: number;
  teacherBToken: string;
  psychologistAToken: string;
  psychologistBToken: string;
  psychologistNullToken: string;
  parentAToken: string;
  designerAToken: string;
  customNoPermToken: string;
  customBatch2PermsToken: string;
  studentA: number;
  studentB: number;
  paymentAId: number;
  adhocSessionB: number;
  payReqAId: number;
  payReqA2Id: number;
  payReqBId: number;
  eventBId: number;
  eventSecretId: number;
  ideaBId: number;
  newsBId: number;
  programId: number;
  campaignAId: number;
  campaignBId: number;
  expenseBId: number;
  leadBId: number;
  mktEnrollReqBId: number;
  regReqPendingId: number;
  pageId: number;
}

async function seedBatch2Data(): Promise<Batch2Seeds> {
  const db = testState.db;
  const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60_000);
  const passwordHash = "$2b$10$abcdefghijklmnopqrstuv0123456789012345678901234567890";

  const [branchA] = await db.insert(branchesTable).values({ name: "Branch A", city: "Algiers" }).returning();
  const [branchB] = await db.insert(branchesTable).values({ name: "Branch B", city: "Oran" }).returning();

  const [level] = await db
    .insert(levelsTable)
    .values({ name: "Level 1", price: 6000, durationWeeks: 12, sessionsPerWeek: 2 })
    .returning();

  const [roleNone] = await db
    .insert(customRolesTable)
    .values({ name: "Viewer", baseTemplate: "teacher", permissions: ["dashboard"] })
    .returning();

  const [roleBatch2] = await db
    .insert(customRolesTable)
    .values({
      name: "Branch Ops",
      baseTemplate: "admin",
      permissions: [
        "dashboard",
        "salaries",
        "financial_requests",
        "settings",
        "schedule",
        "psychologist_sessions",
        "idea_box",
        "news",
        "programs",
        "marketing_hub",
        "registration_requests",
        "web_content",
      ],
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
        fixedMonthlySalary: 40000,
      })
      .returning();
    const token = `b2_${vals.email}`;
    await db.insert(sessionsTable).values({ userId: u.id, token, expiresAt: futureDate });
    return { user: u, token };
  };

  const primaryAdmin = await makeUser({ name: "Primary Admin", email: "b2-admin@test.dz", role: "admin", branchId: null });
  const subAdminA = await makeUser({
    name: "SubAdmin A",
    email: "b2-subadmin-a@test.dz",
    role: "admin",
    branchId: branchA.id,
    customRoleId: roleBatch2.id,
  });
  const subAdminNull = await makeUser({
    name: "SubAdmin Null",
    email: "b2-subadmin-null@test.dz",
    role: "admin",
    branchId: null,
    customRoleId: roleBatch2.id,
  });
  const branchManagerA = await makeUser({ name: "Manager A", email: "b2-mgr-a@test.dz", role: "branch_manager", branchId: branchA.id });
  const accountantA = await makeUser({ name: "Accountant A", email: "b2-acc-a@test.dz", role: "accountant", branchId: branchA.id });
  const receptionistA = await makeUser({ name: "Receptionist A", email: "b2-rec-a@test.dz", role: "receptionist", branchId: branchA.id });
  const receptionistNull = await makeUser({ name: "Receptionist Null", email: "b2-rec-null@test.dz", role: "receptionist", branchId: null });
  const teacherA = await makeUser({ name: "Teacher A", email: "b2-t-a@test.dz", role: "teacher", branchId: branchA.id });
  const teacherA2 = await makeUser({ name: "Teacher A2", email: "b2-t-a2@test.dz", role: "teacher", branchId: branchA.id });
  const teacherB = await makeUser({ name: "Teacher B", email: "b2-t-b@test.dz", role: "teacher", branchId: branchB.id });
  const psyA = await makeUser({ name: "Psy A", email: "b2-psy-a@test.dz", role: "psychologist", branchId: branchA.id });
  const psyB = await makeUser({ name: "Psy B", email: "b2-psy-b@test.dz", role: "psychologist", branchId: branchB.id });
  const psyNull = await makeUser({ name: "Psy Null", email: "b2-psy-null@test.dz", role: "psychologist", branchId: null });
  const parentA = await makeUser({ name: "Parent A", email: "b2-p-a@test.dz", role: "parent", branchId: branchA.id });
  const parentB = await makeUser({ name: "Parent B", email: "b2-p-b@test.dz", role: "parent", branchId: branchB.id });
  const designerA = await makeUser({ name: "Designer A", email: "b2-des-a@test.dz", role: "designer", branchId: branchA.id });
  const customNoPerm = await makeUser({
    name: "Custom None",
    email: "b2-custom-none@test.dz",
    role: "teacher",
    branchId: branchA.id,
    customRoleId: roleNone.id,
  });

  await db.insert(schoolSettingsTable).values({
    id: 1,
    schoolName: "KidSpeak Academy",
    phone: "+213555000111",
    email: "info@kidspeak.dz",
    registrationId: "NIF-SECRET-998877",
    signatureUrl: "/uploads/secret-signature.png",
  });

  const [studentA] = await db
    .insert(studentsTable)
    .values({ name: "Child A", branchId: branchA.id, parentId: parentA.user.id, teacherId: teacherA.user.id, levelId: level.id, enrollmentDate: "2026-09-01" })
    .returning();
  const [studentB] = await db
    .insert(studentsTable)
    .values({ name: "Child B", branchId: branchB.id, parentId: parentB.user.id, teacherId: teacherB.user.id, levelId: level.id, enrollmentDate: "2026-09-01" })
    .returning();

  const [paymentA] = await db
    .insert(paymentsTable)
    .values({
      studentId: studentA.id,
      levelId: level.id,
      amountDue: 6000,
      amountPaid: 3000,
      status: "partially_paid",
      dueDate: "2026-10-01",
    })
    .returning();

  const [groupA] = await db.insert(groupsTable).values({ name: "Group A", branchId: branchA.id, teacherId: teacherA.user.id, levelId: level.id }).returning();
  const [groupB] = await db.insert(groupsTable).values({ name: "Group B", branchId: branchB.id, teacherId: teacherB.user.id, levelId: level.id }).returning();
  await db.insert(groupStudentsTable).values([
    { groupId: groupA.id, studentId: studentA.id },
    { groupId: groupB.id, studentId: studentB.id },
  ]);

  const today = new Date().toISOString().split("T")[0];
  await db.insert(classSessionsTable).values([
    { groupId: groupA.id, teacherId: teacherA.user.id, sessionDate: today, status: "scheduled", lessonTitle: "Session Family A" },
    { groupId: groupB.id, teacherId: teacherB.user.id, sessionDate: today, status: "scheduled", lessonTitle: "Session Family B" },
  ]);

  const [adhocB] = await db
    .insert(adhocSessionsTable)
    .values({
      psychologistId: psyB.user.id,
      studentId: studentB.id,
      sessionDate: today,
      durationMinutes: 45,
      title: "Support B",
    })
    .returning();

  await db.insert(salariesTable).values([
    { employeeId: teacherA.user.id, period: "2026-10", amount: 40000, paidAt: today },
    { employeeId: teacherB.user.id, period: "2026-10", amount: 42000, paidAt: today },
  ]);

  const [payReqA] = await db
    .insert(staffPaymentRequestsTable)
    .values({ staffId: teacherA.user.id, type: "bonus_expense", category: "materials", amount: 5000, reason: "Materials", status: "approved" })
    .returning();
  const [payReqA2] = await db
    .insert(staffPaymentRequestsTable)
    .values({ staffId: teacherA2.user.id, type: "payment_request", amount: 4500, reason: "Extra class", status: "pending" })
    .returning();
  const [payReqB] = await db
    .insert(staffPaymentRequestsTable)
    .values({ staffId: teacherB.user.id, type: "payment_request", amount: 7000, reason: "Branch B request", status: "pending" })
    .returning();

  const [eventB] = await db
    .insert(eventsTable)
    .values({ type: "meeting", title: "Branch B Meeting", date: today, createdBy: teacherB.user.id })
    .returning();
  const [eventSecret] = await db
    .insert(eventsTable)
    .values({ type: "school_event", title: "Secret Admin Event", date: today, createdBy: primaryAdmin.user.id })
    .returning();
  await db.insert(eventInvitationsTable).values({ eventId: eventSecret.id, userId: accountantA.user.id });

  const [ideaB] = await db
    .insert(ideasTable)
    .values({ submittedBy: parentB.user.id, title: "Parent B Idea", description: "Private idea B", category: "event_suggestion" })
    .returning();

  const [newsB] = await db
    .insert(schoolNewsTable)
    .values({ title: "Branch B News", content: "News content B", category: "school_update", authorId: teacherB.user.id })
    .returning();

  const [program] = await db
    .insert(programsTable)
    .values({ name: "Core Phonics", type: "language", leadSpecialistId: psyA.user.id })
    .returning();

  const [campA] = await db
    .insert(campaignsTable)
    .values({
      name: "Camp A",
      nameAr: "حملة أ",
      type: "custom",
      status: "active",
      startDate: "2026-09-01",
      endDate: "2026-12-31",
      slug: "camp-a",
      branchId: branchA.id,
      assignedTo: subAdminA.user.id,
      createdBy: subAdminA.user.id,
    })
    .returning();

  const [campB] = await db
    .insert(campaignsTable)
    .values({
      name: "Camp B",
      nameAr: "حملة ب",
      type: "custom",
      status: "active",
      startDate: "2026-09-01",
      endDate: "2026-12-31",
      slug: "camp-b",
      branchId: branchB.id,
      assignedTo: teacherB.user.id,
      createdBy: primaryAdmin.user.id,
    })
    .returning();

  const [expenseB] = await db
    .insert(campaignExpensesTable)
    .values({ campaignId: campB.id, description: "Flyers B", amount: 3000, category: "print" })
    .returning();

  const [leadB] = await db
    .insert(leadsTable)
    .values({
      campaignId: campB.id,
      parentName: "Lead Parent B",
      parentPhone: "0555999000",
      childName: "Lead Child B",
      status: "new",
      assignedTo: teacherB.user.id,
    })
    .returning();

  const [mktEnrollReqB] = await db
    .insert(marketingEnrollmentRequestsTable)
    .values({
      leadId: leadB.id,
      campaignId: campB.id,
      branchId: branchB.id,
      childName: "Lead Child B",
      parentName: "Lead Parent B",
      parentPhone: "0555999000",
      status: "pending",
    })
    .returning();

  const [regReqPending] = await db
    .insert(registrationRequestsTable)
    .values({
      fullName: "New Parent Applicant",
      email: "applicant@test.dz",
      phone: "0555111222",
      status: "pending",
    })
    .returning();

  await db.insert(cmsSettings).values([
    { key: "landing_v3", valueJson: JSON.stringify({ heroTitle: "KidSpeak" }) },
    { key: "hero", valueJson: JSON.stringify({ headline: "Hello" }) },
    { key: "__storage_upload:secret", valueJson: JSON.stringify({ ownerId: 1 }) },
  ]);

  const [page] = await db
    .insert(customPages)
    .values({
      titleEn: "About",
      titleAr: "عن المدرسة",
      slug: "/about",
      contentEn: "<p>About KidSpeak</p>",
      contentAr: "<p>عن المدرسة</p>",
      status: "published",
    })
    .returning();

  return {
    branchA: branchA.id,
    branchB: branchB.id,
    levelId: level.id,
    primaryAdminToken: primaryAdmin.token,
    subAdminAToken: subAdminA.token,
    subAdminNullToken: subAdminNull.token,
    branchManagerAToken: branchManagerA.token,
    accountantAToken: accountantA.token,
    receptionistAToken: receptionistA.token,
    receptionistNullToken: receptionistNull.token,
    teacherAId: teacherA.user.id,
    teacherAToken: teacherA.token,
    teacherBId: teacherB.user.id,
    teacherBToken: teacherB.token,
    psychologistAToken: psyA.token,
    psychologistBToken: psyB.token,
    psychologistNullToken: psyNull.token,
    parentAToken: parentA.token,
    designerAToken: designerA.token,
    customNoPermToken: customNoPerm.token,
    customBatch2PermsToken: subAdminA.token,
    studentA: studentA.id,
    studentB: studentB.id,
    paymentAId: paymentA.id,
    adhocSessionB: adhocB.id,
    payReqAId: payReqA.id,
    payReqA2Id: payReqA2.id,
    payReqBId: payReqB.id,
    eventBId: eventB.id,
    eventSecretId: eventSecret.id,
    ideaBId: ideaB.id,
    newsBId: newsB.id,
    programId: program.id,
    campaignAId: campA.id,
    campaignBId: campB.id,
    expenseBId: expenseB.id,
    leadBId: leadB.id,
    mktEnrollReqBId: mktEnrollReqB.id,
    regReqPendingId: regReqPending.id,
    pageId: page.id,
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

describe("Group E Batch 2 — financial, schedule, settings, marketing, registration & CMS authorization", () => {
  let ids: Batch2Seeds;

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
    ids = await seedBatch2Data();
  });

  describe("1. Financial endpoints (salaries, earnings, staffPaymentRequests) role & self-scoping", () => {
    it("denies teacher and branch_manager from reading admin financial endpoints with 403", async () => {
      const urls = [
        "/api/salaries",
        "/api/salaries/admin-summary",
        `/api/salaries/employee/${ids.teacherBId}`,
        `/api/earnings/teachers/${ids.teacherBId}`,
        "/api/teacher-payments",
        "/api/staff-payment-requests",
      ];

      for (const url of urls) {
        const resT = await authGet(url, ids.teacherAToken);
        expect(resT.status).toBe(403);
        const resM = await authGet(url, ids.branchManagerAToken);
        expect(resM.status).toBe(403);
      }

      const resPay = await authMutate("post", "/api/salaries", ids.teacherAToken).send({
        employeeId: ids.teacherAId,
        period: "2026-11",
        amount: 40000,
      });
      expect(resPay.status).toBe(403);
    });

    it("denies parents from staff /my financial routes (403) while allowing staff /my reads (200)", async () => {
      const parentDenied = await Promise.all([
        authGet("/api/salaries/my", ids.parentAToken),
        authGet("/api/earnings/my", ids.parentAToken),
        authGet("/api/staff-payment-requests/my", ids.parentAToken),
        authMutate("post", "/api/staff-payment-requests", ids.parentAToken).send({ amount: 1000 }),
      ]);
      for (const r of parentDenied) expect(r.status).toBe(403);

      const teacherAllowed = await Promise.all([
        authGet("/api/salaries/my", ids.teacherAToken),
        authGet("/api/earnings/my", ids.teacherAToken),
        authGet("/api/staff-payment-requests/my", ids.teacherAToken),
      ]);
      for (const r of teacherAllowed) expect(r.status).toBe(200);
      expect(teacherAllowed[0].body.salaries.length).toBe(1);
    });

    it("enforces owner-only confirm-receipt on staff payment requests (even admin gets 404 on another's)", async () => {
      const otherStaff = await authMutate(
        "put",
        `/api/staff-payment-requests/${ids.payReqAId}/confirm-receipt`,
        ids.teacherBToken,
      );
      expect(otherStaff.status).toBe(404);

      const adminOverride = await authMutate(
        "put",
        `/api/staff-payment-requests/${ids.payReqAId}/confirm-receipt`,
        ids.primaryAdminToken,
      );
      expect(adminOverride.status).toBe(404);

      const ownerOk = await authMutate(
        "put",
        `/api/staff-payment-requests/${ids.payReqAId}/confirm-receipt`,
        ids.teacherAToken,
      );
      expect(ownerOk.status).toBe(200);
      expect(ownerOk.body.receiptConfirmedAt).toBeTruthy();
    });
  });

  describe("2. Settings field filtering & write guard", () => {
    it("strips registrationId and signatureUrl for non-privileged roles and exposes them to admin/accountant", async () => {
      const teacherSettings = await authGet("/api/settings", ids.teacherAToken);
      expect(teacherSettings.status).toBe(200);
      expect(teacherSettings.body.schoolName).toBe("KidSpeak Academy");
      expect(teacherSettings.body.registrationId).toBeUndefined();
      expect(teacherSettings.body.signatureUrl).toBeUndefined();

      const parentSettings = await authGet("/api/settings", ids.parentAToken);
      expect(parentSettings.status).toBe(200);
      expect(parentSettings.body.registrationId).toBeUndefined();
      expect(parentSettings.body.signatureUrl).toBeUndefined();

      const accSettings = await authGet("/api/settings", ids.accountantAToken);
      expect(accSettings.status).toBe(200);
      expect(accSettings.body.registrationId).toBe("NIF-SECRET-998877");
      expect(accSettings.body.signatureUrl).toBe("/uploads/secret-signature.png");

      const nonAdminPut = await authMutate("put", "/api/settings", ids.branchManagerAToken).send({
        schoolName: "Hacked Name",
      });
      expect(nonAdminPut.status).toBe(403);
    });
  });

  describe("3. Branch A vs Branch B isolation & branchId=null fail-closed across Batch 2", () => {
    it("blocks Branch A sub-admin from Branch B salaries, earnings, payment requests, schedule events, ideas, news, campaigns, leads & requests with 404", async () => {
      const checks = await Promise.all([
        authGet(`/api/salaries/employee/${ids.teacherBId}`, ids.subAdminAToken),
        authMutate("post", "/api/salaries", ids.subAdminAToken).send({ employeeId: ids.teacherBId, period: "2026-11", amount: 10000, paidAt: "2026-11-01" }),
        authGet(`/api/earnings/teachers/${ids.teacherBId}`, ids.subAdminAToken),
        authMutate("put", `/api/staff-payment-requests/${ids.payReqBId}/approve`, ids.subAdminAToken),
        authMutate("put", `/api/events/${ids.eventBId}`, ids.subAdminAToken).send({ title: "Hijack" }),
        authMutate("delete", `/api/events/${ids.eventBId}`, ids.subAdminAToken),
        authMutate("patch", `/api/ideas/${ids.ideaBId}`, ids.subAdminAToken).send({ status: "approved" }),
        authMutate("delete", `/api/news/${ids.newsBId}`, ids.subAdminAToken),
        authMutate("post", "/api/programs", ids.subAdminAToken).send({ name: "Prog X", type: "language", leadSpecialistId: ids.teacherBId }),
        authGet(`/api/campaigns/${ids.campaignBId}`, ids.subAdminAToken),
        authGet(`/api/campaigns/${ids.campaignBId}/leads`, ids.subAdminAToken),
        authGet(`/api/campaigns/${ids.campaignBId}/roi`, ids.subAdminAToken),
        authMutate("post", `/api/campaigns/${ids.campaignBId}/expenses`, ids.subAdminAToken).send({ description: "X", amount: 500 }),
        authMutate("delete", `/api/campaigns/expenses/${ids.expenseBId}`, ids.subAdminAToken),
        authMutate("patch", `/api/leads/${ids.leadBId}`, ids.subAdminAToken).send({ status: "contacted" }),
        authMutate("post", `/api/marketing-enrollment-requests/${ids.mktEnrollReqBId}/approve`, ids.subAdminAToken).send({}),
        authMutate("post", `/api/marketing-enrollment-requests/${ids.mktEnrollReqBId}/reject`, ids.subAdminAToken).send({}),
      ]);

      for (const res of checks) {
        expect(res.status).toBe(404);
      }

      const campList = await authGet("/api/campaigns", ids.subAdminAToken);
      expect(campList.status).toBe(200);
      expect(campList.body.map((c: any) => c.id)).toEqual([ids.campaignAId]);
    });

    it("isolates adhocSessions & schedule/my by branch and hides uninvited school events", async () => {
      const psyBCross = await authMutate("post", "/api/adhoc-sessions", ids.psychologistAToken).send({
        studentId: ids.studentB,
        sessionDate: "2026-12-01",
        durationMinutes: 45,
      });
      expect(psyBCross.status).toBe(404);

      const psyDelCross = await authMutate("delete", `/api/adhoc-sessions/${ids.adhocSessionB}`, ids.psychologistAToken);
      expect(psyDelCross.status).toBe(404);

      const psyNullList = await authGet("/api/adhoc-sessions/my", ids.psychologistNullToken);
      expect(psyNullList.status).toBe(200);
      expect(psyNullList.body).toEqual([]);

      const psyNullPost = await authMutate("post", "/api/adhoc-sessions", ids.psychologistNullToken).send({
        studentId: ids.studentA,
        sessionDate: "2026-12-01",
      });
      expect(psyNullPost.status).toBe(403);

      const parentSched = await authGet("/api/schedule/my", ids.parentAToken);
      expect(parentSched.status).toBe(200);
      const titles = parentSched.body.map((item: any) => item.title);
      expect(titles).toContain("Group A");
      expect(titles).not.toContain("Group B");
      expect(titles).not.toContain("Secret Admin Event");

      const accSched = await authGet("/api/schedule/my", ids.accountantAToken);
      expect(accSched.status).toBe(200);
      expect(accSched.body.some((item: any) => item.title === "Secret Admin Event")).toBe(true);
    });

    it("fails closed on subAdminNull and receptionistNull and binds created parent branchId on registration approval", async () => {
      const [salNull, reqNull, campNull, regNull] = await Promise.all([
        authGet("/api/salaries", ids.subAdminNullToken),
        authGet("/api/staff-payment-requests", ids.subAdminNullToken),
        authGet("/api/campaigns", ids.subAdminNullToken),
        authGet("/api/admin/registration-requests", ids.receptionistNullToken),
      ]);
      expect(salNull.body).toEqual([]);
      expect(reqNull.body).toEqual([]);
      expect(campNull.body).toEqual([]);
      expect(regNull.body).toEqual([]);

      const spoofBranch = await authMutate(
        "post",
        `/api/admin/registration-requests/${ids.regReqPendingId}/approve`,
        ids.receptionistAToken,
      ).send({
        loginEmail: "approved-parent@test.dz",
        password: "Password123",
        branchId: ids.branchB,
      });
      expect(spoofBranch.status).toBe(403);

      const approveOk = await authMutate(
        "post",
        `/api/admin/registration-requests/${ids.regReqPendingId}/approve`,
        ids.receptionistAToken,
      ).send({
        loginEmail: "approved-parent@test.dz",
        password: "Password123",
      });
      expect(approveOk.status).toBe(200);
      expect(approveOk.body.user.branchId).toBe(ids.branchA);
    });
  });

  describe("4. Custom roles & CMS role guards", () => {
    it("blocks custom role without Batch 2 permissions with 403 and allows custom role with permissions", async () => {
      const denied = await Promise.all([
        authGet("/api/schedule/my", ids.customNoPermToken),
        authGet("/api/ideas", ids.customNoPermToken),
        authGet("/api/news", ids.customNoPermToken),
        authGet("/api/programs", ids.customNoPermToken),
        authGet("/api/campaigns", ids.customNoPermToken),
        authGet("/api/admin/registration-requests", ids.customNoPermToken),
        authGet("/api/admin/cms/settings/landing_v3", ids.customNoPermToken),
      ]);
      for (const r of denied) expect(r.status).toBe(403);

      const allowedIdeas = await authGet("/api/ideas", ids.customBatch2PermsToken);
      expect(allowedIdeas.status).toBe(200);

      const allowedCms = await authGet("/api/admin/cms/settings/landing_v3", ids.customBatch2PermsToken);
      expect(allowedCms.status).toBe(200);
    });

    it("allows branch_manager on landing_v3 CMS but blocks non-landing CMS keys, internal __ keys, and pages", async () => {
      const mgrLanding = await authGet("/api/admin/cms/settings/landing_v3", ids.branchManagerAToken);
      expect(mgrLanding.status).toBe(200);

      const mgrHero = await authGet("/api/admin/cms/settings/hero", ids.branchManagerAToken);
      expect(mgrHero.status).toBe(403);

      const mgrPages = await authGet("/api/admin/cms/pages", ids.branchManagerAToken);
      expect(mgrPages.status).toBe(403);

      const internalKey = await authGet("/api/admin/cms/settings/__storage_upload:secret", ids.primaryAdminToken);
      expect(internalKey.status).toBe(403);

      const missingPageDelete = await authMutate("delete", "/api/admin/cms/pages/999999", ids.primaryAdminToken);
      expect(missingPageDelete.status).toBe(404);
    });
  });

  describe("5. Follow-up checks: permission key parity, base role reads, invited events & receipts", () => {
    it("matches every requireAccess({ permission }) key across routes/*.ts against frontend ALL_PERMISSIONS", () => {
      const routesDir = __dirname;
      const permsPath = path.resolve(routesDir, "../../../kidspeak/src/lib/permissions.ts");
      const permsSource = fs.readFileSync(permsPath, "utf8");
      const allPermsBlock = permsSource.match(/ALL_PERMISSIONS\s*=\s*\[([\s\S]*?)\]\s*as const/);
      expect(allPermsBlock).toBeTruthy();
      const defined = new Set<string>(
        [...(allPermsBlock?.[1].matchAll(/"([^"]+)"/g) ?? [])].map((m) => m[1]),
      );

      const routeFiles = fs
        .readdirSync(routesDir)
        .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));

      const usedKeys = new Set<string>();
      for (const file of routeFiles) {
        const src = fs.readFileSync(path.join(routesDir, file), "utf8");
        for (const match of src.matchAll(/requireAccess\(\{([\s\S]*?)\}\)/g)) {
          const permMatch = match[1].match(/permission\s*:\s*(\[[\s\S]*?\]|"[^"]+")/);
          if (!permMatch) continue;
          for (const keyMatch of permMatch[1].matchAll(/"([^"]+)"/g)) {
            usedKeys.add(keyMatch[1]);
          }
        }
      }

      expect(usedKeys.size).toBeGreaterThan(0);
      const missing = [...usedKeys].filter((k) => !defined.has(k));
      expect(missing).toEqual([]);
    });

    it("allows all base roles including parent to read GET /api/news and GET /api/programs", async () => {
      const tokens = [
        ids.primaryAdminToken,
        ids.branchManagerAToken,
        ids.accountantAToken,
        ids.receptionistAToken,
        ids.teacherAToken,
        ids.psychologistAToken,
        ids.designerAToken,
        ids.parentAToken,
      ];

      for (const token of tokens) {
        const [newsRes, programsRes] = await Promise.all([
          authGet("/api/news", token),
          authGet("/api/programs", token),
        ]);
        expect(newsRes.status).toBe(200);
        expect(Array.isArray(newsRes.body)).toBe(true);
        expect(programsRes.status).toBe(200);
        expect(Array.isArray(programsRes.body)).toBe(true);
      }
    });

    it("returns invited school events on GET /api/events for non-admins without leaking uninvited events or invitee lists", async () => {
      const invitedAcc = await authGet("/api/events", ids.accountantAToken);
      expect(invitedAcc.status).toBe(200);
      expect(invitedAcc.body.length).toBe(1);
      expect(invitedAcc.body[0].id).toBe(ids.eventSecretId);
      expect(invitedAcc.body[0].title).toBe("Secret Admin Event");
      expect(invitedAcc.body[0].invitees).toBeUndefined();

      const uninvitedParent = await authGet("/api/events", ids.parentAToken);
      expect(uninvitedParent.status).toBe(200);
      expect(uninvitedParent.body).toEqual([]);

      const deniedCustom = await authGet("/api/events", ids.customNoPermToken);
      expect(deniedCustom.status).toBe(403);
    });

    it("allows parent and receptionist to print enrollment receipt while keeping registrationId/signatureUrl stripped from /settings", async () => {
      for (const token of [ids.parentAToken, ids.receptionistAToken]) {
        const [settingsRes, receiptRes] = await Promise.all([
          authGet("/api/settings", token),
          authGet(`/api/payments/${ids.paymentAId}/enrollment-receipt`, token),
        ]);
        expect(settingsRes.status).toBe(200);
        expect(settingsRes.body.registrationId).toBeUndefined();
        expect(settingsRes.body.signatureUrl).toBeUndefined();
        expect(settingsRes.body.schoolName).toBe("KidSpeak Academy");

        expect(receiptRes.status).toBe(200);
        expect(receiptRes.body.receiptNumber).toContain("ENR-");
        expect(receiptRes.body.registrationId).toBeUndefined();
        expect(receiptRes.body.signatureUrl).toBeUndefined();
      }
    });
  });

  // Note: cannot be verified meaningfully without a real PostgreSQL instance because production
  // runs DATABASE_PROVIDER=postgresql (pgTable / jsonb / serial / SQL casts like ::int).
  it.skip("verifies PostgreSQL dialect SQL queries & foreign-key cascade behavior against live DATABASE_URL", () => {});
});
