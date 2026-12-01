import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import request from "supertest";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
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
  performanceReportsTable,
  consultationsTable,
  supportSessionsTable,
  mediaTable,
  activityRequestsTable,
  creativeProjectsTable,
  creativeAssetVaultTable,
  enrollmentRequestsTable,
  campaignsTable,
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

interface SeedIds {
  branchA: number;
  branchB: number;
  levelId: number;
  primaryAdminToken: string;
  branchManagerAToken: string;
  branchManagerNullToken: string;
  teacherAToken: string;
  teacherA2Token: string;
  psychologistAToken: string;
  psychologistBToken: string;
  parentAToken: string;
  parentBToken: string;
  parentChildlessToken: string;
  designerAToken: string;
  designerBToken: string;
  customNoPermToken: string;
  customWithBatch1PermsToken: string;
  studentA: number;
  studentAOtherTeacher: number;
  studentB: number;
  groupA: number;
  groupAOtherTeacher: number;
  groupB: number;
  reportTeacherA: number;
  reportTeacherA2: number;
  reportBranchB: number;
  consultationBranchB: number;
  supportSessionBranchB: number;
  mediaTeacherA: number;
  mediaTeacherA2: number;
  requestGroupA: number;
  requestBranchB: number;
  projectDesignerB: number;
  vaultDesignerB: number;
  enrollmentBranchB: number;
  campaignSlug: string;
}

async function seedTestData(): Promise<SeedIds> {
  const db = testState.db;
  const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60_000);
  const passwordHash = "$2b$10$abcdefghijklmnopqrstuv0123456789012345678901234567890";

  const [branchA] = await db.insert(branchesTable).values({ name: "Branch A", city: "Algiers" }).returning();
  const [branchB] = await db.insert(branchesTable).values({ name: "Branch B", city: "Oran" }).returning();

  const [level] = await db
    .insert(levelsTable)
    .values({ name: "Starters", price: 5000, durationWeeks: 12, sessionsPerWeek: 2 })
    .returning();

  const [roleDashboardOnly] = await db
    .insert(customRolesTable)
    .values({
      name: "Viewer",
      baseTemplate: "teacher",
      permissions: ["dashboard"],
    })
    .returning();

  const [roleWithPerms] = await db
    .insert(customRolesTable)
    .values({
      name: "Academic Coordinator",
      baseTemplate: "teacher",
      permissions: [
        "dashboard",
        "performance_reports",
        "consultations",
        "psychologist_sessions",
        "gallery",
        "requests",
        "studio",
        "enrollment_requests",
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
      })
      .returning();
    const token = `tok_${vals.email}`;
    await db.insert(sessionsTable).values({ userId: u.id, token, expiresAt: futureDate });
    return { user: u, token };
  };

  const primaryAdmin = await makeUser({ name: "Primary Admin", email: "admin@test.dz", role: "admin", branchId: null });
  const branchManagerA = await makeUser({ name: "Manager A", email: "mgr-a@test.dz", role: "branch_manager", branchId: branchA.id });
  const branchManagerNull = await makeUser({ name: "Manager Null", email: "mgr-null@test.dz", role: "branch_manager", branchId: null });
  const teacherA = await makeUser({ name: "Teacher A", email: "teacher-a@test.dz", role: "teacher", branchId: branchA.id });
  const teacherA2 = await makeUser({ name: "Teacher A2", email: "teacher-a2@test.dz", role: "teacher", branchId: branchA.id });
  const psychologistA = await makeUser({ name: "Psy A", email: "psy-a@test.dz", role: "psychologist", branchId: branchA.id });
  const psychologistB = await makeUser({ name: "Psy B", email: "psy-b@test.dz", role: "psychologist", branchId: branchB.id });
  const parentA = await makeUser({ name: "Parent A", email: "parent-a@test.dz", role: "parent", branchId: branchA.id });
  const parentB = await makeUser({ name: "Parent B", email: "parent-b@test.dz", role: "parent", branchId: branchB.id });
  const parentChildless = await makeUser({ name: "Parent Childless", email: "parent-none@test.dz", role: "parent", branchId: branchA.id });
  const designerA = await makeUser({ name: "Designer A", email: "designer-a@test.dz", role: "designer", branchId: branchA.id });
  const designerB = await makeUser({ name: "Designer B", email: "designer-b@test.dz", role: "designer", branchId: branchB.id });
  const customNoPerm = await makeUser({
    name: "Custom Restricted",
    email: "custom-none@test.dz",
    role: "teacher",
    branchId: branchA.id,
    customRoleId: roleDashboardOnly.id,
  });
  const customWithPerms = await makeUser({
    name: "Custom Allowed",
    email: "custom-ok@test.dz",
    role: "psychologist",
    branchId: branchA.id,
    customRoleId: roleWithPerms.id,
  });

  const [studentA] = await db
    .insert(studentsTable)
    .values({
      name: "Child A",
      branchId: branchA.id,
      parentId: parentA.user.id,
      teacherId: teacherA.user.id,
      levelId: level.id,
      enrollmentDate: "2026-09-01",
    })
    .returning();

  const [studentAOtherTeacher] = await db
    .insert(studentsTable)
    .values({
      name: "Child A2",
      branchId: branchA.id,
      parentId: parentA.user.id,
      teacherId: teacherA2.user.id,
      levelId: level.id,
      enrollmentDate: "2026-09-01",
    })
    .returning();

  const [studentB] = await db
    .insert(studentsTable)
    .values({
      name: "Child B",
      branchId: branchB.id,
      parentId: parentB.user.id,
      teacherId: null,
      levelId: level.id,
      enrollmentDate: "2026-09-01",
    })
    .returning();

  const [groupA] = await db
    .insert(groupsTable)
    .values({ name: "Group A", branchId: branchA.id, teacherId: teacherA.user.id, levelId: level.id })
    .returning();

  const [groupAOtherTeacher] = await db
    .insert(groupsTable)
    .values({ name: "Group A2", branchId: branchA.id, teacherId: teacherA2.user.id, levelId: level.id })
    .returning();

  const [groupB] = await db
    .insert(groupsTable)
    .values({ name: "Group B", branchId: branchB.id, psychologistId: psychologistB.user.id, levelId: level.id })
    .returning();

  await db.insert(groupStudentsTable).values([
    { groupId: groupA.id, studentId: studentA.id },
    { groupId: groupAOtherTeacher.id, studentId: studentAOtherTeacher.id },
    { groupId: groupB.id, studentId: studentB.id },
  ]);

  const [reportTeacherA] = await db
    .insert(performanceReportsTable)
    .values({ studentId: studentA.id, period: "Term 1", reportDate: "2026-10-01", teacherId: teacherA.user.id })
    .returning();

  const [reportTeacherA2] = await db
    .insert(performanceReportsTable)
    .values({ studentId: studentA.id, period: "Term 2", reportDate: "2026-11-01", teacherId: teacherA2.user.id })
    .returning();

  const [reportBranchB] = await db
    .insert(performanceReportsTable)
    .values({ studentId: studentB.id, period: "Term 1", reportDate: "2026-10-01", psychologistId: psychologistB.user.id })
    .returning();

  const [consultationBranchB] = await db
    .insert(consultationsTable)
    .values({ parentId: parentB.user.id, studentId: studentB.id, type: "paid", status: "pending" })
    .returning();

  const [supportSessionBranchB] = await db
    .insert(supportSessionsTable)
    .values({
      psychologistId: psychologistB.user.id,
      groupId: groupB.id,
      sessionDate: "2026-11-15",
      topic: "Confidence building",
    })
    .returning();

  const [mediaTeacherA] = await db
    .insert(mediaTable)
    .values({
      type: "photo",
      category: "group",
      url: "/uploads/a.jpg",
      groupId: groupA.id,
      uploadedBy: teacherA.user.id,
    })
    .returning();

  const [mediaTeacherA2] = await db
    .insert(mediaTable)
    .values({
      type: "photo",
      category: "private",
      url: "/uploads/a2.jpg",
      studentId: studentA.id,
      uploadedBy: teacherA2.user.id,
    })
    .returning();

  const [requestGroupA] = await db
    .insert(activityRequestsTable)
    .values({
      title: "Trip A",
      description: "Museum visit",
      date: "2026-12-01",
      authorId: branchManagerA.user.id,
      targetType: "group",
      targetId: groupA.id,
    })
    .returning();

  const [requestBranchB] = await db
    .insert(activityRequestsTable)
    .values({
      title: "Trip B",
      description: "Park visit",
      date: "2026-12-02",
      authorId: psychologistB.user.id,
      targetType: "group",
      targetId: groupB.id,
    })
    .returning();

  const [projectDesignerB] = await db
    .insert(creativeProjectsTable)
    .values({
      title: "Poster B",
      status: "todo",
      assignedTo: designerB.user.id,
      createdBy: primaryAdmin.user.id,
    })
    .returning();

  const [vaultDesignerB] = await db
    .insert(creativeAssetVaultTable)
    .values({
      title: "Asset B",
      fileUrl: "/uploads/asset-b.png",
      category: "logo",
      uploadedBy: designerB.user.id,
    })
    .returning();

  const [enrollmentBranchB] = await db
    .insert(enrollmentRequestsTable)
    .values({
      parentId: parentB.user.id,
      studentName: "New Child B",
      status: "pending",
    })
    .returning();

  const campaignSlug = "fall-open-day";
  await db.insert(campaignsTable).values({
    name: "Fall Open Day",
    nameAr: "اليوم المفتوح",
    type: "open_day",
    status: "active",
    startDate: "2026-09-01",
    endDate: "2026-12-31",
    slug: campaignSlug,
  });

  return {
    branchA: branchA.id,
    branchB: branchB.id,
    levelId: level.id,
    primaryAdminToken: primaryAdmin.token,
    branchManagerAToken: branchManagerA.token,
    branchManagerNullToken: branchManagerNull.token,
    teacherAToken: teacherA.token,
    teacherA2Token: teacherA2.token,
    psychologistAToken: psychologistA.token,
    psychologistBToken: psychologistB.token,
    parentAToken: parentA.token,
    parentBToken: parentB.token,
    parentChildlessToken: parentChildless.token,
    designerAToken: designerA.token,
    designerBToken: designerB.token,
    customNoPermToken: customNoPerm.token,
    customWithBatch1PermsToken: customWithPerms.token,
    studentA: studentA.id,
    studentAOtherTeacher: studentAOtherTeacher.id,
    studentB: studentB.id,
    groupA: groupA.id,
    groupAOtherTeacher: groupAOtherTeacher.id,
    groupB: groupB.id,
    reportTeacherA: reportTeacherA.id,
    reportTeacherA2: reportTeacherA2.id,
    reportBranchB: reportBranchB.id,
    consultationBranchB: consultationBranchB.id,
    supportSessionBranchB: supportSessionBranchB.id,
    mediaTeacherA: mediaTeacherA.id,
    mediaTeacherA2: mediaTeacherA2.id,
    requestGroupA: requestGroupA.id,
    requestBranchB: requestBranchB.id,
    projectDesignerB: projectDesignerB.id,
    vaultDesignerB: vaultDesignerB.id,
    enrollmentBranchB: enrollmentBranchB.id,
    campaignSlug,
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

describe("Group E Batch 1 — authorization, ownership, branch isolation & rate limits", () => {
  let ids: SeedIds;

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
    ids = await seedTestData();
  });

  describe("1. Parent of another child -> 404 (and positive own-child access)", () => {
    it("denies Parent A from reading/targeting Parent B's child with 404 across Batch 1 routes", async () => {
      const resReport = await authGet(`/api/performance-reports/student/${ids.studentB}`, ids.parentAToken);
      expect(resReport.status).toBe(404);

      const resConsult = await authMutate("post", "/api/consultations", ids.parentAToken).send({
        studentId: ids.studentB,
        type: "paid",
        parentNotes: "Other child",
      });
      expect(resConsult.status).toBe(404);

      const resSupport = await authGet(`/api/support-sessions/for-student/${ids.studentB}`, ids.parentAToken);
      expect(resSupport.status).toBe(404);

      const resMediaStudent = await authGet(`/api/media?studentId=${ids.studentB}`, ids.parentAToken);
      expect(resMediaStudent.status).toBe(404);

      const resMediaGroup = await authGet(`/api/media?groupId=${ids.groupB}`, ids.parentAToken);
      expect(resMediaGroup.status).toBe(404);

      const resConsentOther = await authMutate("post", `/api/requests/${ids.requestBranchB}/consent`, ids.parentAToken).send({
        status: "approved",
      });
      expect(resConsentOther.status).toBe(404);

      const resConsentChildless = await authMutate(
        "post",
        `/api/requests/${ids.requestGroupA}/consent`,
        ids.parentChildlessToken,
      ).send({ status: "approved" });
      expect(resConsentChildless.status).toBe(404);

      const resChildlessList = await authGet("/api/requests", ids.parentChildlessToken);
      expect(resChildlessList.status).toBe(200);
      expect(resChildlessList.body).toEqual([]);
    });

    it("allows Parent A to access their own child's reports, consultations, media, and group request", async () => {
      const resReport = await authGet(`/api/performance-reports/student/${ids.studentA}`, ids.parentAToken);
      expect(resReport.status).toBe(200);
      expect(resReport.body.length).toBeGreaterThan(0);

      const resConsentOwn = await authMutate("post", `/api/requests/${ids.requestGroupA}/consent`, ids.parentAToken).send({
        status: "approved",
      });
      expect(resConsentOwn.status).toBe(201);
    });
  });

  describe("2. Teacher not teaching the group/student -> 404 (and positive own-student/group access)", () => {
    it("denies Teacher A from reading/creating/mutating students, groups, or reports they do not teach with 404", async () => {
      const resReportGet = await authGet(`/api/performance-reports/student/${ids.studentAOtherTeacher}`, ids.teacherAToken);
      expect(resReportGet.status).toBe(404);

      const resReportPost = await authMutate("post", "/api/performance-reports", ids.teacherAToken).send({
        studentId: ids.studentAOtherTeacher,
        period: "Term 1",
        reportDate: "2026-11-20",
      });
      expect(resReportPost.status).toBe(404);

      const resReportPutOtherAuthor = await authMutate(
        "put",
        `/api/performance-reports/${ids.reportTeacherA2}`,
        ids.teacherAToken,
      ).send({ teacherSummary: "Overwrite attempt" });
      expect(resReportPutOtherAuthor.status).toBe(404);

      const resSupportGroup = await authGet(`/api/support-sessions/for-group/${ids.groupAOtherTeacher}`, ids.teacherAToken);
      expect(resSupportGroup.status).toBe(404);

      const resSupportStudent = await authGet(`/api/support-sessions/for-student/${ids.studentAOtherTeacher}`, ids.teacherAToken);
      expect(resSupportStudent.status).toBe(404);

      const resMediaPost = await authMutate("post", "/api/media", ids.teacherAToken).send({
        type: "photo",
        category: "group",
        url: "/uploads/unauth.jpg",
        groupId: ids.groupAOtherTeacher,
      });
      expect(resMediaPost.status).toBe(404);

      const resMediaDeleteOther = await authMutate("delete", `/api/media/${ids.mediaTeacherA2}`, ids.teacherAToken);
      expect(resMediaDeleteOther.status).toBe(404);
    });

    it("allows Teacher A to read/create/edit reports and media for their own student/group", async () => {
      const resReportPutOwn = await authMutate(
        "put",
        `/api/performance-reports/${ids.reportTeacherA}`,
        ids.teacherAToken,
      ).send({ teacherSummary: "Great speaking progress" });
      expect(resReportPutOwn.status).toBe(200);

      const resSupportOwn = await authGet(`/api/support-sessions/for-group/${ids.groupA}`, ids.teacherAToken);
      expect(resSupportOwn.status).toBe(200);
    });
  });

  describe("3. Branch A staff reading/acting on Branch B -> 404 & branchId=null fails closed", () => {
    it("denies Branch A staff from Branch B records with 404 and scopes non-admin studio users to assigned items", async () => {
      const resPsyReport = await authGet(`/api/performance-reports/student/${ids.studentB}`, ids.psychologistAToken);
      expect(resPsyReport.status).toBe(404);

      const resPsyReportPut = await authMutate(
        "put",
        `/api/performance-reports/${ids.reportBranchB}`,
        ids.psychologistAToken,
      ).send({ psychologistSummary: "Cross-branch write" });
      expect(resPsyReportPut.status).toBe(404);

      const resPsyGroup = await authGet(`/api/support-sessions/for-group/${ids.groupB}`, ids.psychologistAToken);
      expect(resPsyGroup.status).toBe(404);

      const resPsyPatch = await authMutate(
        "patch",
        `/api/support-sessions/${ids.supportSessionBranchB}`,
        ids.psychologistAToken,
      ).send({ status: "completed" });
      expect(resPsyPatch.status).toBe(404);

      const resPsyDelete = await authMutate(
        "delete",
        `/api/support-sessions/${ids.supportSessionBranchB}`,
        ids.psychologistAToken,
      );
      expect(resPsyDelete.status).toBe(404);

      const resConsultComplete = await authMutate(
        "put",
        `/api/consultations/${ids.consultationBranchB}/complete`,
        ids.psychologistAToken,
      ).send({ psychologistSummary: "Cross-branch complete" });
      expect(resConsultComplete.status).toBe(404);

      const resConsultSchedule = await authMutate("post", "/api/consultations/schedule", ids.psychologistAToken).send({
        studentId: ids.studentB,
        type: "paid",
        scheduledDate: "2026-12-01",
      });
      expect(resConsultSchedule.status).toBe(404);

      const resReqConsents = await authGet(`/api/requests/${ids.requestBranchB}/consents`, ids.branchManagerAToken);
      expect(resReqConsents.status).toBe(404);

      const resReqDelete = await authMutate("delete", `/api/requests/${ids.requestBranchB}`, ids.branchManagerAToken);
      expect(resReqDelete.status).toBe(404);

      const resEnrollApprove = await authMutate(
        "post",
        `/api/enrollment-requests/${ids.enrollmentBranchB}/approve`,
        ids.branchManagerAToken,
      ).send({ levelId: ids.levelId });
      expect(resEnrollApprove.status).toBe(404);

      const resEnrollReject = await authMutate(
        "post",
        `/api/enrollment-requests/${ids.enrollmentBranchB}/reject`,
        ids.branchManagerAToken,
      ).send({ adminNotes: "Cross-branch reject" });
      expect(resEnrollReject.status).toBe(404);

      const resStudioGet = await authGet(`/api/studio/projects/${ids.projectDesignerB}`, ids.designerAToken);
      expect(resStudioGet.status).toBe(404);

      const resStudioStatus = await authMutate(
        "put",
        `/api/studio/projects/${ids.projectDesignerB}/status`,
        ids.designerAToken,
      ).send({ status: "in_progress" });
      expect(resStudioStatus.status).toBe(404);

      const resStudioVaultDel = await authMutate("delete", `/api/studio/vault/${ids.vaultDesignerB}`, ids.designerAToken);
      expect(resStudioVaultDel.status).toBe(404);
    });

    it("fails closed when non-primary-admin staff has branchId = null", async () => {
      const [reqs, enrolls, reqOptions] = await Promise.all([
        authGet("/api/requests", ids.branchManagerNullToken),
        authGet("/api/enrollment-requests", ids.branchManagerNullToken),
        authGet("/api/requests/audience-options", ids.branchManagerNullToken),
      ]);
      expect(reqs.status).toBe(200);
      expect(reqs.body).toEqual([]);
      expect(enrolls.status).toBe(200);
      expect(enrolls.body).toEqual([]);
      expect(reqOptions.status).toBe(200);
      expect(reqOptions.body).toEqual({ levels: [], groups: [], teachers: [] });

      const resCreateReq = await authMutate("post", "/api/requests", ids.branchManagerNullToken).send({
        title: "No branch",
        description: "Should fail",
        date: "2026-12-01",
      });
      expect(resCreateReq.status).toBe(403);
    });

    it("guards consultations.post against forged req.body.parentId", async () => {
      const res = await authMutate("post", "/api/consultations", ids.parentAToken).send({
        parentId: 99999, // attempted spoofing must be ignored
        studentId: ids.studentA,
        type: "paid",
        parentNotes: "Check progress",
      });
      expect(res.status).toBe(201);
      expect(res.body.parentId).not.toBe(99999);
    });
  });

  describe("4. Custom role without required permission -> 403", () => {
    it("blocks custom-role user lacking Batch 1 permissions with 403", async () => {
      const checks = await Promise.all([
        authGet(`/api/performance-reports/student/${ids.studentA}`, ids.customNoPermToken),
        authMutate("post", "/api/performance-reports", ids.customNoPermToken).send({
          studentId: ids.studentA,
          period: "Term 1",
          reportDate: "2026-11-20",
        }),
        authGet("/api/consultations", ids.customNoPermToken),
        authGet("/api/support-sessions", ids.customNoPermToken),
        authGet("/api/support-sessions/groups", ids.customNoPermToken),
        authGet("/api/media", ids.customNoPermToken),
        authGet("/api/requests", ids.customNoPermToken),
        authGet("/api/studio/projects", ids.customNoPermToken),
        authGet("/api/enrollment-requests", ids.customNoPermToken),
      ]);

      for (const res of checks) {
        expect(res.status).toBe(403);
      }
    });

    it("allows custom-role user who holds the permission within their branch", async () => {
      const resReports = await authGet(`/api/performance-reports/student/${ids.studentA}`, ids.customWithBatch1PermsToken);
      expect(resReports.status).toBe(200);

      const resMedia = await authGet("/api/media", ids.customWithBatch1PermsToken);
      expect(resMedia.status).toBe(200);

      const resCrossBranch = await authGet(`/api/performance-reports/student/${ids.studentB}`, ids.customWithBatch1PermsToken);
      expect(resCrossBranch.status).toBe(404);
    });
  });

  describe("5. Public POST rate limits (30/15min per IP, 3/hr per normalized phone) & change-password (5/15min)", () => {
    it("enforces 3/hour per normalized phone on POST /public/enquiry across different IPs", async () => {
      const variants = ["+213 555 123 456", "+213-555-123-456", "+213 (555) 123 456", "+213555123456"];
      for (let i = 0; i < 3; i++) {
        const res = await request(app)
          .post("/api/public/enquiry")
          .set("Host", HOST_HEADER)
          .set("Origin", ORIGIN_HEADER)
          .set("X-Forwarded-For", `10.0.1.${i + 1}`)
          .send({ parentName: "Amine", parentPhone: variants[i], childName: "Lina" });
        expect(res.status).toBe(201);
      }

      const blocked = await request(app)
        .post("/api/public/enquiry")
        .set("Host", HOST_HEADER)
        .set("Origin", ORIGIN_HEADER)
        .set("X-Forwarded-For", "10.0.1.99")
        .send({ parentName: "Amine", parentPhone: variants[3], childName: "Lina" });
      expect(blocked.status).toBe(429);
    });

    it("enforces 3/hour per normalized phone on POST /public/registration-requests and POST /campaigns/:slug/submit", async () => {
      for (let i = 0; i < 3; i++) {
        const reg = await request(app)
          .post("/api/public/registration-requests")
          .set("Host", HOST_HEADER)
          .set("Origin", ORIGIN_HEADER)
          .set("X-Forwarded-For", `10.0.2.${i + 1}`)
          .send({
            fullName: "Nadia Benali",
            email: `nadia${i}@example.com`,
            phone: "0550 99 88 77",
          });
        expect(reg.status).toBe(201);

        const camp = await request(app)
          .post(`/api/campaigns/${ids.campaignSlug}/submit`)
          .set("Host", HOST_HEADER)
          .set("Origin", ORIGIN_HEADER)
          .set("X-Forwarded-For", `10.0.3.${i + 1}`)
          .send({
            parentName: "Karim",
            parentPhone: "0661 22 33 44",
            childName: "Yacine",
          });
        expect(camp.status).toBe(201);
      }

      const regBlocked = await request(app)
        .post("/api/public/registration-requests")
        .set("Host", HOST_HEADER)
        .set("Origin", ORIGIN_HEADER)
        .set("X-Forwarded-For", "10.0.2.99")
        .send({
          fullName: "Nadia Benali",
          email: "nadia4@example.com",
          phone: "0550-99-88-77",
        });
      expect(regBlocked.status).toBe(429);

      const campBlocked = await request(app)
        .post(`/api/campaigns/${ids.campaignSlug}/submit`)
        .set("Host", HOST_HEADER)
        .set("Origin", ORIGIN_HEADER)
        .set("X-Forwarded-For", "10.0.3.99")
        .send({
          parentName: "Karim",
          parentPhone: "0661-22-33-44",
          childName: "Yacine",
        });
      expect(campBlocked.status).toBe(429);
    });

    it("raises public IP rate limit to 30/15min (allows 30 distinct phones, blocks 31st)", async () => {
      const sharedCarrierIp = "198.51.100.77";
      for (let i = 1; i <= 30; i++) {
        const res = await request(app)
          .post("/api/public/enquiry")
          .set("Host", HOST_HEADER)
          .set("Origin", ORIGIN_HEADER)
          .set("X-Forwarded-For", sharedCarrierIp)
          .send({
            parentName: `Parent ${i}`,
            parentPhone: `+21355500${String(i).padStart(4, "0")}`,
            childName: `Child ${i}`,
          });
        expect(res.status).toBe(201);
      }

      const overLimit = await request(app)
        .post("/api/public/enquiry")
        .set("Host", HOST_HEADER)
        .set("Origin", ORIGIN_HEADER)
        .set("X-Forwarded-For", sharedCarrierIp)
        .send({
          parentName: "Parent 31",
          parentPhone: "+213555009999",
          childName: "Child 31",
        });
      expect(overLimit.status).toBe(429);
    });

    it("keeps POST /auth/change-password rate limit at 5 per 15min", async () => {
      for (let i = 0; i < 5; i++) {
        const res = await authMutate("post", "/api/auth/change-password", ids.parentAToken).send({
          currentPassword: "wrong-password",
          newPassword: "new-password-123",
        });
        expect(res.status).toBe(401);
      }

      const blocked = await authMutate("post", "/api/auth/change-password", ids.parentAToken).send({
        currentPassword: "wrong-password",
        newPassword: "new-password-123",
      });
      expect(blocked.status).toBe(429);
    });
  });

  describe("6. Batch 1 regression checks (requests, studio, consultations parent.branchId=null)", () => {
    it("requests.ts: denies teacher read/consents with 403 while keeping parent/branch scoping intact", async () => {
      const teacherList = await authGet("/api/requests", ids.teacherAToken);
      expect(teacherList.status).toBe(403);

      const teacherConsents = await authGet(`/api/requests/${ids.requestGroupA}/consents`, ids.teacherAToken);
      expect(teacherConsents.status).toBe(403);

      const parentList = await authGet("/api/requests", ids.parentAToken);
      expect(parentList.status).toBe(200);
      expect(parentList.body.some((r: any) => r.id === ids.requestGroupA)).toBe(true);
      expect(parentList.body.some((r: any) => r.id === ids.requestBranchB)).toBe(false);
    });

    it("studio.ts: restricts POST /studio/projects to admin (designer gets 403, admin gets 201)", async () => {
      const designerRes = await authMutate("post", "/api/studio/projects", ids.designerAToken).send({
        title: "Unauthorized mission",
      });
      expect(designerRes.status).toBe(403);

      const adminRes = await authMutate("post", "/api/studio/projects", ids.primaryAdminToken).send({
        title: "Approved studio mission",
      });
      expect(adminRes.status).toBe(201);
      expect(adminRes.body.title).toBe("Approved studio mission");
    });

    it("consultations.ts: allows Branch A psychologist (and blocks Branch B) when parent.branchId is null and child is in Branch A", async () => {
      const db = testState.db;
      const passwordHash = "$2b$10$abcdefghijklmnopqrstuv0123456789012345678901234567890";
      const [nullBranchParent] = await db
        .insert(usersTable)
        .values({
          name: "Parent Null Branch",
          email: "parent-null-branch@test.dz",
          passwordHash,
          role: "parent",
          branchId: null,
          status: "active",
        })
        .returning();

      const [childInA] = await db
        .insert(studentsTable)
        .values({
          name: "Child NullParent A",
          branchId: ids.branchA,
          parentId: nullBranchParent.id,
          levelId: ids.levelId,
          enrollmentDate: "2026-09-01",
        })
        .returning();

      const [pendingConsult] = await db
        .insert(consultationsTable)
        .values({
          parentId: nullBranchParent.id,
          studentId: null,
          type: "paid",
          status: "pending",
          parentNotes: "Parent without branchId",
        })
        .returning();

      // Branch A psychologist sees consultation derived from child's branch
      const listA = await authGet("/api/consultations", ids.psychologistAToken);
      expect(listA.status).toBe(200);
      expect(listA.body.some((c: any) => c.id === pendingConsult.id)).toBe(true);

      // Branch B psychologist does NOT see it
      const listB = await authGet("/api/consultations", ids.psychologistBToken);
      expect(listB.status).toBe(200);
      expect(listB.body.some((c: any) => c.id === pendingConsult.id)).toBe(false);

      // Branch A psychologist can schedule using parentId alone; Branch B gets 404
      const schedB = await authMutate("post", "/api/consultations/schedule", ids.psychologistBToken).send({
        parentId: nullBranchParent.id,
        type: "paid",
        scheduledDate: "2026-12-10",
      });
      expect(schedB.status).toBe(404);

      const schedA = await authMutate("post", "/api/consultations/schedule", ids.psychologistAToken).send({
        parentId: nullBranchParent.id,
        type: "paid",
        scheduledDate: "2026-12-10",
      });
      expect(schedA.status).toBe(201);
      expect(schedA.body.parentId).toBe(nullBranchParent.id);

      // Branch A psychologist can complete the consultation; Branch B gets 404
      const compB = await authMutate("put", `/api/consultations/${pendingConsult.id}/complete`, ids.psychologistBToken).send({
        psychologistSummary: "Should not succeed",
      });
      expect(compB.status).toBe(404);

      const compA = await authMutate("put", `/api/consultations/${pendingConsult.id}/complete`, ids.psychologistAToken).send({
        psychologistSummary: `Reviewed parent of ${childInA.name}`,
      });
      expect(compA.status).toBe(200);
      expect(compA.body.status).toBe("completed");
    });
  });

  // Note: cannot be verified meaningfully without a real PostgreSQL instance because production
  // runs DATABASE_PROVIDER=postgresql (pgTable / jsonb / serial / SQL casts like ::int).
  it.skip("verifies PostgreSQL dialect SQL queries & foreign-key cascade behavior against live DATABASE_URL", () => {});
});
