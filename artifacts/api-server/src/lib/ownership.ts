import { eq, and } from "drizzle-orm";
import {
  db,
  branchesTable,
  studentsTable,
  groupsTable,
  groupStudentsTable,
  paymentsTable,
  classSessionsTable,
} from "@workspace/db";
import type { AuthUser } from "../middlewares/auth";

export type StudentRow = typeof studentsTable.$inferSelect;
export type GroupRow = typeof groupsTable.$inferSelect;
export type PaymentRow = typeof paymentsTable.$inferSelect;
export type ClassSessionRow = typeof classSessionsTable.$inferSelect;

export function isPrimaryAdmin(user: AuthUser): boolean {
  return user.role === "admin" && !user.customRoleId;
}

/**
 * Resolves an explicit default branch ID for record creation:
 * - For non-primary-admin staff: returns their branchId (or null to fail closed)
 * - For primary admin: returns explicit requestedBranchId, else DEFAULT_BRANCH_ID env,
 *   else the sole branch ID in single-branch deployments, else null.
 */
export async function resolveBranchIdForWrite(
  user: AuthUser,
  requestedBranchId?: number | null,
): Promise<number | null> {
  if (!isPrimaryAdmin(user)) {
    return user.branchId ?? null;
  }
  if (requestedBranchId != null && Number.isInteger(requestedBranchId) && requestedBranchId > 0) {
    return requestedBranchId;
  }
  const rawDefault = process.env.DEFAULT_BRANCH_ID?.trim();
  if (rawDefault) {
    const parsed = Number.parseInt(rawDefault, 10);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  const allBranches = await db.select({ id: branchesTable.id }).from(branchesTable).limit(2);
  if (allBranches.length === 1) {
    return allBranches[0].id;
  }
  return null;
}

/**
 * Returns all student IDs taught by a teacher (either directly via
 * students.teacherId or via group_students -> groups.teacherId), scoped to branchId.
 */
export async function getTeacherStudentIds(teacherId: number, branchId: number): Promise<number[]> {
  const [directRows, groupRows] = await Promise.all([
    db
      .select({ id: studentsTable.id })
      .from(studentsTable)
      .where(and(eq(studentsTable.teacherId, teacherId), eq(studentsTable.branchId, branchId))),
    db
      .select({ studentId: groupStudentsTable.studentId })
      .from(groupStudentsTable)
      .innerJoin(groupsTable, eq(groupStudentsTable.groupId, groupsTable.id))
      .innerJoin(studentsTable, eq(groupStudentsTable.studentId, studentsTable.id))
      .where(and(eq(groupsTable.teacherId, teacherId), eq(studentsTable.branchId, branchId))),
  ]);

  return [...new Set([...directRows.map((r) => r.id), ...groupRows.map((r) => r.studentId)])];
}

/**
 * Returns the list of accessible student IDs for list filtering, or `null`
 * if the user is allowed to list all students across the school.
 * Non-primary-admin staff with branchId === null fail closed (`[]`).
 */
export async function getAccessibleStudentIds(user: AuthUser): Promise<number[] | null> {
  if (isPrimaryAdmin(user)) {
    return null;
  }

  if (user.role === "parent") {
    const rows = await db
      .select({ id: studentsTable.id })
      .from(studentsTable)
      .where(eq(studentsTable.parentId, user.id));
    return rows.map((r) => r.id);
  }

  // All non-primary-admin staff fail closed when unassigned to a branch
  if (user.branchId == null) {
    return [];
  }

  if (user.role === "teacher") {
    return getTeacherStudentIds(user.id, user.branchId);
  }

  if (
    user.role === "branch_manager" ||
    user.role === "psychologist" ||
    user.role === "accountant" ||
    user.role === "receptionist" ||
    Boolean(user.customRoleId)
  ) {
    const rows = await db
      .select({ id: studentsTable.id })
      .from(studentsTable)
      .where(eq(studentsTable.branchId, user.branchId));
    return rows.map((r) => r.id);
  }

  return [];
}

/**
 * Fetches a student by ID and verifies ownership/scope access.
 * Returns `null` both when not found and when inaccessible (callers return 404).
 */
export async function getAccessibleStudent(
  user: AuthUser,
  studentId: number,
): Promise<StudentRow | null> {
  const [student] = await db
    .select()
    .from(studentsTable)
    .where(eq(studentsTable.id, studentId));

  if (!student) return null;

  if (isPrimaryAdmin(user)) {
    return student;
  }

  if (user.role === "parent") {
    return student.parentId === user.id ? student : null;
  }

  // Fail closed when non-primary-admin staff lack branchId or branch mismatches
  if (user.branchId == null || student.branchId !== user.branchId) {
    return null;
  }

  if (user.role === "teacher") {
    if (student.teacherId === user.id) return student;
    const [link] = await db
      .select({ studentId: groupStudentsTable.studentId })
      .from(groupStudentsTable)
      .innerJoin(groupsTable, eq(groupStudentsTable.groupId, groupsTable.id))
      .where(
        and(
          eq(groupStudentsTable.studentId, studentId),
          eq(groupsTable.teacherId, user.id),
        ),
      )
      .limit(1);
    return link ? student : null;
  }

  if (
    user.role === "branch_manager" ||
    user.role === "psychologist" ||
    user.role === "accountant" ||
    user.role === "receptionist" ||
    Boolean(user.customRoleId)
  ) {
    return student;
  }

  return null;
}

/**
 * Fetches a payment by ID and verifies ownership/scope via its student record.
 * Returns `null` when missing or inaccessible (callers return 404).
 */
export async function getAccessiblePayment(
  user: AuthUser,
  paymentId: number,
): Promise<{ payment: PaymentRow; student: StudentRow } | null> {
  const [payment] = await db
    .select()
    .from(paymentsTable)
    .where(eq(paymentsTable.id, paymentId));

  if (!payment) return null;

  const student = await getAccessibleStudent(user, payment.studentId);
  if (!student) return null;

  return { payment, student };
}

/**
 * Fetches a group by ID and verifies ownership/scope access.
 * Returns `null` when missing or inaccessible (callers return 404).
 */
export async function getAccessibleGroup(
  user: AuthUser,
  groupId: number,
  options?: { allowPsychologistAny?: boolean },
): Promise<GroupRow | null> {
  const [group] = await db
    .select()
    .from(groupsTable)
    .where(eq(groupsTable.id, groupId));

  if (!group) return null;

  if (isPrimaryAdmin(user)) {
    return group;
  }

  if (user.role === "parent") return null;

  // Fail closed when non-primary-admin staff lack branchId or branch mismatches
  if (user.branchId == null || group.branchId !== user.branchId) {
    return null;
  }

  if (user.role === "teacher") {
    return group.teacherId === user.id ? group : null;
  }

  if (user.role === "psychologist") {
    if (options?.allowPsychologistAny) return group;
    return group.teacherId === user.id || group.psychologistId === user.id ? group : null;
  }

  if (
    user.role === "branch_manager" ||
    user.role === "receptionist" ||
    Boolean(user.customRoleId)
  ) {
    return group;
  }

  return null;
}

/**
 * Fetches a class session by ID and verifies ownership/scope via its group or direct assignment.
 * Returns `null` when missing or inaccessible (callers return 404).
 */
export async function getAccessibleSession(
  user: AuthUser,
  sessionId: number,
): Promise<{ session: ClassSessionRow; group: GroupRow } | null> {
  const [session] = await db
    .select()
    .from(classSessionsTable)
    .where(eq(classSessionsTable.id, sessionId));

  if (!session) return null;

  const [group] = await db
    .select()
    .from(groupsTable)
    .where(eq(groupsTable.id, session.groupId));

  if (!group) return null;

  if (isPrimaryAdmin(user)) {
    return { session, group };
  }

  if (user.role === "parent") return null;

  // Fail closed when non-primary-admin staff lack branchId or branch mismatches
  if (user.branchId == null || group.branchId !== user.branchId) {
    return null;
  }

  if (user.role === "teacher") {
    return group.teacherId === user.id || session.teacherId === user.id ? { session, group } : null;
  }

  if (user.role === "psychologist") {
    return group.teacherId === user.id ||
      group.psychologistId === user.id ||
      session.psychologistId === user.id
      ? { session, group }
      : null;
  }

  if (
    user.role === "branch_manager" ||
    user.role === "receptionist" ||
    Boolean(user.customRoleId)
  ) {
    return { session, group };
  }

  return null;
}
