import { Router, type IRouter, type Request, type Response } from "express";
import { db, mediaTable, studentsTable, groupsTable, usersTable, groupStudentsTable } from "@workspace/db";
import { eq, desc, inArray, and } from "drizzle-orm";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { getAccessibleGroup, getAccessibleStudent, isPrimaryAdmin } from "../lib/ownership";

const router: IRouter = Router();

const GALLERY_VIEW_ROLES = [
  "admin",
  "branch_manager",
  "teacher",
  "psychologist",
  "accountant",
  "receptionist",
  "photographer",
  "designer",
  "marketer",
  "parent",
];

/** Resolves the set of student IDs, group IDs, teacher IDs, and branch IDs a parent's children belong to */
async function getParentContext(parentId: number) {
  const studentRows = await db
    .select({ id: studentsTable.id, branchId: studentsTable.branchId })
    .from(studentsTable)
    .where(eq(studentsTable.parentId, parentId));
  const childIds = studentRows.map((s) => s.id);
  const childBranchIds = [
    ...new Set(studentRows.map((s) => s.branchId).filter((b): b is number => b != null)),
  ];

  let childGroupIds: number[] = [];
  let childTeacherIds: number[] = [];

  if (childIds.length > 0) {
    const groupRows = await db
      .select({ groupId: groupStudentsTable.groupId })
      .from(groupStudentsTable)
      .where(inArray(groupStudentsTable.studentId, childIds));
    childGroupIds = [...new Set(groupRows.map((g) => g.groupId))];

    if (childGroupIds.length > 0) {
      const teacherRows = await db
        .select({ teacherId: groupsTable.teacherId })
        .from(groupsTable)
        .where(inArray(groupsTable.id, childGroupIds));
      childTeacherIds = [
        ...new Set(teacherRows.map((t) => t.teacherId).filter((id): id is number => id != null)),
      ];
    }
  }

  return { childIds, childGroupIds, childTeacherIds, childBranchIds };
}

type MediaRowWithMeta = {
  media: typeof mediaTable.$inferSelect;
  studentBranchId: number | null;
  groupBranchId: number | null;
  uploaderName: string | null;
  uploaderRole: (typeof usersTable.$inferSelect)["role"] | null;
  uploaderBranchId: number | null;
  uploaderCustomRoleId: number | null;
};

async function fetchMediaWithMeta() {
  return db
    .select({
      media: mediaTable,
      studentBranchId: studentsTable.branchId,
      groupBranchId: groupsTable.branchId,
      uploaderName: usersTable.name,
      uploaderRole: usersTable.role,
      uploaderBranchId: usersTable.branchId,
      uploaderCustomRoleId: usersTable.customRoleId,
    })
    .from(mediaTable)
    .leftJoin(studentsTable, eq(mediaTable.studentId, studentsTable.id))
    .leftJoin(groupsTable, eq(mediaTable.groupId, groupsTable.id))
    .leftJoin(usersTable, eq(mediaTable.uploadedBy, usersTable.id))
    .orderBy(desc(mediaTable.createdAt));
}

function filterParentMedia(rows: MediaRowWithMeta[], ctx: Awaited<ReturnType<typeof getParentContext>>) {
  return rows.filter(({ media: m, uploaderRole, uploaderBranchId, uploaderCustomRoleId }) => {
    if (m.category === "global") {
      if (m.uploadedBy == null) return true;
      if (uploaderRole === "admin" && uploaderCustomRoleId == null) return true;
      return uploaderBranchId != null && ctx.childBranchIds.includes(uploaderBranchId);
    }
    if (m.category === "teacher_broadcast") {
      return m.uploadedBy != null && ctx.childTeacherIds.includes(m.uploadedBy);
    }
    if (m.category === "private" || m.category === "talkshow") {
      return m.studentId != null && ctx.childIds.includes(m.studentId);
    }
    if (m.category === "group") {
      return m.groupId != null && ctx.childGroupIds.includes(m.groupId);
    }
    return false;
  });
}

function filterStaffBranchMedia(rows: MediaRowWithMeta[], branchId: number) {
  return rows.filter(({ media: m, studentBranchId, groupBranchId, uploaderRole, uploaderBranchId, uploaderCustomRoleId }) => {
    if (m.studentId != null) return studentBranchId === branchId;
    if (m.groupId != null) return groupBranchId === branchId;
    if (m.category === "global") {
      if (m.uploadedBy == null) return true;
      if (uploaderRole === "admin" && uploaderCustomRoleId == null) return true;
      return uploaderBranchId === branchId;
    }
    return uploaderBranchId === branchId;
  });
}

/**
 * GET /media
 * List media with filters: category, type, studentId, groupId
 */
router.get(
  "/media",
  requireAuth,
  requireAccess({ roles: GALLERY_VIEW_ROLES, permission: "gallery" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const { category, type, studentId, groupId } = req.query as Record<string, string>;

    if (studentId) {
      const parsedStudentId = Number.parseInt(studentId, 10);
      if (Number.isNaN(parsedStudentId)) {
        res.status(400).json({ error: "Invalid studentId" });
        return;
      }
      const accessible = await getAccessibleStudent(user, parsedStudentId);
      if (!accessible) {
        res.status(404).json({ error: "Student not found" });
        return;
      }
    }

    if (groupId) {
      const parsedGroupId = Number.parseInt(groupId, 10);
      if (Number.isNaN(parsedGroupId)) {
        res.status(400).json({ error: "Invalid groupId" });
        return;
      }
      if (user.role === "parent") {
        const ctx = await getParentContext(user.id);
        if (!ctx.childGroupIds.includes(parsedGroupId)) {
          res.status(404).json({ error: "Group not found" });
          return;
        }
      } else {
        const accessibleGroup = await getAccessibleGroup(user, parsedGroupId, { allowPsychologistAny: true });
        if (!accessibleGroup) {
          res.status(404).json({ error: "Group not found" });
          return;
        }
      }
    }

    try {
      if (!isPrimaryAdmin(user) && user.role !== "parent" && user.branchId == null) {
        res.json([]);
        return;
      }

      let rows = await fetchMediaWithMeta();

      if (user.role === "parent") {
        const ctx = await getParentContext(user.id);
        rows = filterParentMedia(rows, ctx);
      } else if (!isPrimaryAdmin(user)) {
        rows = filterStaffBranchMedia(rows, user.branchId!);
      }

      if (category) rows = rows.filter((r) => r.media.category === category);
      if (type) rows = rows.filter((r) => r.media.type === type);
      if (studentId) rows = rows.filter((r) => r.media.studentId === Number.parseInt(studentId, 10));
      if (groupId) rows = rows.filter((r) => r.media.groupId === Number.parseInt(groupId, 10));

      const enriched = rows.map(({ media: m, uploaderName }) => ({
        ...m,
        createdAt: m.createdAt.toISOString(),
        uploaderName: uploaderName ?? "",
      }));

      res.json(enriched);
    } catch (err) {
      console.error("Error fetching media:", err);
      res.status(500).json({ error: "Failed to fetch media" });
    }
  },
);

/**
 * GET /media/upload-context
 * Returns the groups and students the current user (teacher/admin) can upload for.
 */
router.get(
  "/media/upload-context",
  requireAuth,
  requireAccess({ roles: ["admin", "teacher"], permission: "gallery" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;

    try {
      let groups: { id: number; name: string }[] = [];
      let students: { id: number; name: string; groupId: number }[] = [];

      if (!isPrimaryAdmin(user) && user.branchId == null) {
        res.json({ groups: [], students: [] });
        return;
      }

      if (user.role === "teacher") {
        groups = await db
          .select({ id: groupsTable.id, name: groupsTable.name })
          .from(groupsTable)
          .where(and(eq(groupsTable.teacherId, user.id), eq(groupsTable.branchId, user.branchId!)));
      } else if (isPrimaryAdmin(user)) {
        groups = await db.select({ id: groupsTable.id, name: groupsTable.name }).from(groupsTable);
      } else {
        groups = await db
          .select({ id: groupsTable.id, name: groupsTable.name })
          .from(groupsTable)
          .where(eq(groupsTable.branchId, user.branchId!));
      }

      if (groups.length > 0) {
        const groupIds = groups.map((g) => g.id);
        students = await db
          .select({ id: studentsTable.id, name: studentsTable.name, groupId: groupStudentsTable.groupId })
          .from(groupStudentsTable)
          .innerJoin(studentsTable, eq(groupStudentsTable.studentId, studentsTable.id))
          .where(inArray(groupStudentsTable.groupId, groupIds));
      }

      const seen = new Set<number>();
      const uniqueStudents = students.filter((s) => {
        if (seen.has(s.id)) return false;
        seen.add(s.id);
        return true;
      });

      res.json({ groups, students: uniqueStudents });
    } catch (err) {
      console.error("Error fetching upload context:", err);
      res.status(500).json({ error: "Failed to fetch upload context" });
    }
  },
);

/**
 * POST /media
 */
router.post(
  "/media",
  requireAuth,
  requireAccess({ roles: ["admin", "teacher"], permission: "gallery" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    if (!isPrimaryAdmin(user) && user.branchId == null) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const { type, category, url, thumbnailUrl, description, studentId, groupId } = req.body ?? {};

    const VALID_TYPES = ["photo", "video"];
    const VALID_CATEGORIES = ["group", "private", "talkshow", "teacher_broadcast", "global"];

    if (!type || !VALID_TYPES.includes(type)) {
      res.status(400).json({ error: "type must be 'photo' or 'video'" });
      return;
    }
    if (!category || !VALID_CATEGORIES.includes(category)) {
      res.status(400).json({ error: `category must be one of: ${VALID_CATEGORIES.join(", ")}` });
      return;
    }
    if (!url || typeof url !== "string") {
      res.status(400).json({ error: "url is required" });
      return;
    }

    if (category === "group" && !groupId) {
      res.status(400).json({ error: "groupId is required for group media" });
      return;
    }
    if ((category === "private" || category === "talkshow") && !studentId) {
      res.status(400).json({ error: "studentId is required for private/talkshow media" });
      return;
    }

    let parsedStudentId: number | null = null;
    if (studentId != null && studentId !== "") {
      parsedStudentId = Number.parseInt(String(studentId), 10);
      if (Number.isNaN(parsedStudentId)) {
        res.status(400).json({ error: "Invalid studentId" });
        return;
      }
      const student = await getAccessibleStudent(user, parsedStudentId);
      if (!student) {
        res.status(404).json({ error: "Student not found" });
        return;
      }
    }

    let parsedGroupId: number | null = null;
    if (groupId != null && groupId !== "") {
      parsedGroupId = Number.parseInt(String(groupId), 10);
      if (Number.isNaN(parsedGroupId)) {
        res.status(400).json({ error: "Invalid groupId" });
        return;
      }
      const group = await getAccessibleGroup(user, parsedGroupId);
      if (!group) {
        res.status(404).json({ error: "Group not found" });
        return;
      }
    }

    try {
      const [inserted] = await db
        .insert(mediaTable)
        .values({
          type,
          category,
          url,
          thumbnailUrl: thumbnailUrl ?? null,
          description: description ?? null,
          studentId: parsedStudentId,
          groupId: parsedGroupId,
          uploadedBy: user.id,
        })
        .returning();

      res.status(201).json({ ...inserted, createdAt: inserted.createdAt.toISOString() });
    } catch (err) {
      console.error("Error creating media:", err);
      res.status(500).json({ error: "Failed to create media entry" });
    }
  },
);

/**
 * GET /media/new-count
 */
router.get(
  "/media/new-count",
  requireAuth,
  requireAccess({ roles: GALLERY_VIEW_ROLES, permission: "gallery" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;

    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 7);

    try {
      if (!isPrimaryAdmin(user) && user.role !== "parent" && user.branchId == null) {
        res.json({ count: 0 });
        return;
      }

      const rows = await fetchMediaWithMeta();
      const recent = rows.filter((r) => new Date(r.media.createdAt) > cutoff);

      if (user.role === "parent") {
        const ctx = await getParentContext(user.id);
        res.json({ count: filterParentMedia(recent, ctx).length });
      } else if (isPrimaryAdmin(user)) {
        res.json({ count: recent.length });
      } else {
        res.json({ count: filterStaffBranchMedia(recent, user.branchId!).length });
      }
    } catch (err) {
      console.error("Error fetching new-count:", err);
      res.status(500).json({ error: "Failed to fetch count" });
    }
  },
);

/**
 * DELETE /media/:id
 */
router.delete(
  "/media/:id",
  requireAuth,
  requireAccess({ roles: ["admin", "teacher"], permission: "gallery" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;

    const id = Number.parseInt(req.params.id as string, 10);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }

    try {
      const [m] = await db.select().from(mediaTable).where(eq(mediaTable.id, id));
      if (!m) {
        res.status(404).json({ error: "Media not found" });
        return;
      }

      if (!isPrimaryAdmin(user)) {
        if (user.branchId == null) {
          res.status(404).json({ error: "Media not found" });
          return;
        }
        if (user.role === "teacher" && m.uploadedBy !== user.id) {
          res.status(404).json({ error: "Media not found" });
          return;
        }
        if (m.studentId != null) {
          const student = await getAccessibleStudent(user, m.studentId);
          if (!student) {
            res.status(404).json({ error: "Media not found" });
            return;
          }
        } else if (m.groupId != null) {
          const group = await getAccessibleGroup(user, m.groupId);
          if (!group) {
            res.status(404).json({ error: "Media not found" });
            return;
          }
        } else if (m.uploadedBy != null) {
          const [uploader] = await db
            .select({ branchId: usersTable.branchId })
            .from(usersTable)
            .where(eq(usersTable.id, m.uploadedBy));
          if (!uploader || uploader.branchId !== user.branchId) {
            res.status(404).json({ error: "Media not found" });
            return;
          }
        } else {
          res.status(404).json({ error: "Media not found" });
          return;
        }
      }

      await db.delete(mediaTable).where(eq(mediaTable.id, id));
      res.json({ success: true });
    } catch (err) {
      console.error("Error deleting media:", err);
      res.status(500).json({ error: "Failed to delete media" });
    }
  },
);

export default router;
