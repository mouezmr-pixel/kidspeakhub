import { Router, type IRouter, type Request, type Response } from "express";
import path from "path";
import { or, eq, inArray, like } from "drizzle-orm";
import {
  db,
  messagesTable,
  mediaTable,
  ideasTable,
  projectFilesTable,
  creativeAssetVaultTable,
  schoolNewsTable,
  studentsTable,
  usersTable,
  groupStudentsTable,
  groupsTable,
} from "@workspace/db";
import { ObjectStorageService, ObjectNotFoundError } from "../lib/objectStorage";
import { ObjectPermission, setObjectAclPolicy } from "../lib/objectAcl";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { getAccessibleStudent, isPrimaryAdmin } from "../lib/ownership";

const router: IRouter = Router();
const objectStorageService = new ObjectStorageService();

const MAX_UPLOAD_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

const ALLOWED_UPLOAD_MIME_TYPES = new Set<string>([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/ogg",
  "audio/mp4",
  "audio/webm",
]);

const BLOCKED_EXTENSIONS = new Set<string>([
  ".svg",
  ".html",
  ".htm",
  ".xhtml",
  ".js",
  ".mjs",
  ".cjs",
  ".php",
  ".exe",
  ".dll",
  ".sh",
  ".bat",
  ".cmd",
  ".ps1",
]);

const requireUploadAccess = requireAccess({
  roles: [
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
  ],
  permission: ["gallery", "studio", "idea_box", "inbox", "web_content", "news"],
});

function extractRawPath(param: unknown): string {
  if (Array.isArray(param)) {
    return param.join("/");
  }
  return typeof param === "string" ? param : "";
}

function sanitizeStorageSubpath(raw: string): string | null {
  if (!raw || raw.includes("\0") || raw.includes("\\")) {
    return null;
  }
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  if (decoded.includes("\0") || decoded.includes("\\")) {
    return null;
  }
  const segments = decoded.split("/").filter((s) => s.length > 0);
  if (segments.length === 0 || segments.some((s) => s === "." || s === "..")) {
    return null;
  }
  return segments.join("/");
}

function urlMatchesObjectPath(storedUrl: string | null | undefined, objectPath: string): boolean {
  if (!storedUrl) return false;
  const trimmed = storedUrl.trim();
  if (!trimmed) return false;
  const suffix = objectPath.startsWith("/objects/") ? objectPath.slice("/objects/".length) : objectPath;
  return (
    trimmed === objectPath ||
    trimmed === `/api/storage${objectPath}` ||
    trimmed === `/api/storage/objects/${suffix}` ||
    trimmed === suffix ||
    trimmed.endsWith(objectPath)
  );
}

async function canUserAccessDomainObject(user: AuthUser, objectPath: string): Promise<boolean> {
  const pattern = `%${objectPath.slice("/objects/".length)}`;

  // 1. Inbox attachments — only sender or recipient
  const msgRows = await db
    .select({
      fromUserId: messagesTable.fromUserId,
      toUserId: messagesTable.toUserId,
      attachmentUrl: messagesTable.attachmentUrl,
    })
    .from(messagesTable)
    .where(like(messagesTable.attachmentUrl, pattern));

  for (const m of msgRows) {
    if (urlMatchesObjectPath(m.attachmentUrl, objectPath)) {
      if (m.fromUserId === user.id || m.toUserId === user.id) {
        return true;
      }
    }
  }

  // 2. Gallery media — parent only sees their child/group/teacher/global media; staff sees branch/allowed
  const mediaRows = await db
    .select({
      category: mediaTable.category,
      studentId: mediaTable.studentId,
      groupId: mediaTable.groupId,
      uploadedBy: mediaTable.uploadedBy,
      url: mediaTable.url,
      thumbnailUrl: mediaTable.thumbnailUrl,
    })
    .from(mediaTable)
    .where(or(like(mediaTable.url, pattern), like(mediaTable.thumbnailUrl, pattern)));

  for (const m of mediaRows) {
    if (!urlMatchesObjectPath(m.url, objectPath) && !urlMatchesObjectPath(m.thumbnailUrl, objectPath)) {
      continue;
    }
    if (m.category === "global" || m.uploadedBy === user.id) {
      return true;
    }
    if (user.role === "parent") {
      if (m.studentId != null) {
        const s = await getAccessibleStudent(user, m.studentId);
        if (s) return true;
      }
      if (m.category === "group" && m.groupId != null) {
        const childRows = await db
          .select({ id: studentsTable.id })
          .from(studentsTable)
          .where(eq(studentsTable.parentId, user.id));
        const childIds = childRows.map((c) => c.id);
        if (childIds.length > 0) {
          const memberships = await db
            .select({ groupId: groupStudentsTable.groupId })
            .from(groupStudentsTable)
            .where(inArray(groupStudentsTable.studentId, childIds));
          if (memberships.some((gm) => gm.groupId === m.groupId)) {
            return true;
          }
        }
      }
      if (m.category === "teacher_broadcast" && m.uploadedBy != null) {
        const childRows = await db
          .select({ id: studentsTable.id, teacherId: studentsTable.teacherId })
          .from(studentsTable)
          .where(eq(studentsTable.parentId, user.id));
        if (childRows.some((c) => c.teacherId === m.uploadedBy)) {
          return true;
        }
        const childIds = childRows.map((c) => c.id);
        if (childIds.length > 0) {
          const teacherMatches = await db
            .select({ teacherId: groupsTable.teacherId })
            .from(groupStudentsTable)
            .innerJoin(groupsTable, eq(groupStudentsTable.groupId, groupsTable.id))
            .where(inArray(groupStudentsTable.studentId, childIds));
          if (teacherMatches.some((t) => t.teacherId === m.uploadedBy)) {
            return true;
          }
        }
      }
    } else {
      return true;
    }
  }

  // 3. Idea box attachments — author or admin
  const ideaRows = await db
    .select({ submittedBy: ideasTable.submittedBy, attachmentUrl: ideasTable.attachmentUrl })
    .from(ideasTable)
    .where(like(ideasTable.attachmentUrl, pattern));
  for (const idea of ideaRows) {
    if (urlMatchesObjectPath(idea.attachmentUrl, objectPath)) {
      if (idea.submittedBy === user.id || user.role === "admin") {
        return true;
      }
    }
  }

  // 4. Creative studio project files & asset vault — studio roles or studio permission
  const hasStudioAccess =
    ["admin", "designer", "marketer", "photographer"].includes(user.role) ||
    user.permissions.includes("studio");
  if (hasStudioAccess) {
    const [studioFiles, vaultFiles] = await Promise.all([
      db.select({ fileUrl: projectFilesTable.fileUrl }).from(projectFilesTable).where(like(projectFilesTable.fileUrl, pattern)),
      db.select({ fileUrl: creativeAssetVaultTable.fileUrl }).from(creativeAssetVaultTable).where(like(creativeAssetVaultTable.fileUrl, pattern)),
    ]);
    if (
      studioFiles.some((f) => urlMatchesObjectPath(f.fileUrl, objectPath)) ||
      vaultFiles.some((f) => urlMatchesObjectPath(f.fileUrl, objectPath))
    ) {
      return true;
    }
  }

  // 5. School news images — readable by all authenticated portal users
  const newsRows = await db
    .select({ imageUrl: schoolNewsTable.imageUrl })
    .from(schoolNewsTable)
    .where(like(schoolNewsTable.imageUrl, pattern));
  if (newsRows.some((n) => urlMatchesObjectPath(n.imageUrl, objectPath))) {
    return true;
  }

  // 6. Student profile pictures — only users who can access that student
  const studentRows = await db
    .select({ id: studentsTable.id, profilePicture: studentsTable.profilePicture })
    .from(studentsTable)
    .where(like(studentsTable.profilePicture, pattern));
  for (const s of studentRows) {
    if (urlMatchesObjectPath(s.profilePicture, objectPath)) {
      const accessible = await getAccessibleStudent(user, s.id);
      if (accessible) return true;
    }
  }

  // 7. User profile pictures — owner or staff
  const userRows = await db
    .select({ id: usersTable.id, branchId: usersTable.branchId, profilePicture: usersTable.profilePicture })
    .from(usersTable)
    .where(like(usersTable.profilePicture, pattern));
  for (const u of userRows) {
    if (urlMatchesObjectPath(u.profilePicture, objectPath)) {
      if (u.id === user.id) return true;
      if (user.role !== "parent") {
        if (isPrimaryAdmin(user) || (user.branchId != null && u.branchId === user.branchId)) {
          return true;
        }
      }
    }
  }

  return false;
}

/**
 * POST /storage/uploads/request-url
 * Request a presigned URL for file upload. Restricted by role/permission, MIME allowlist, and size cap.
 */
router.post("/storage/uploads/request-url", requireAuth, requireUploadAccess, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const { name, size, contentType } = req.body ?? {};

  if (typeof name !== "string" || !name.trim() || name.includes("\0")) {
    res.status(400).json({ error: "Invalid file name" });
    return;
  }

  const safeName = path.basename(name.trim());
  if (!safeName || safeName.length > 255) {
    res.status(400).json({ error: "Invalid file name" });
    return;
  }

  const ext = path.extname(safeName).toLowerCase();
  if (BLOCKED_EXTENSIONS.has(ext)) {
    res.status(400).json({ error: "File extension is not permitted" });
    return;
  }

  const numericSize = typeof size === "number" ? size : Number(size);
  if (!Number.isFinite(numericSize) || numericSize <= 0) {
    res.status(400).json({ error: "Invalid file size" });
    return;
  }
  if (numericSize > MAX_UPLOAD_SIZE_BYTES) {
    res.status(413).json({ error: `File size exceeds maximum allowed (${MAX_UPLOAD_SIZE_BYTES / (1024 * 1024)} MB)` });
    return;
  }

  if (typeof contentType !== "string" || !contentType.trim()) {
    res.status(400).json({ error: "contentType is required" });
    return;
  }
  const normalizedMime = contentType.split(";")[0].trim().toLowerCase();
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(normalizedMime)) {
    res.status(400).json({ error: "Unsupported file type" });
    return;
  }

  try {
    const uploadURL = await objectStorageService.getObjectEntityUploadURL();
    const objectPath = objectStorageService.normalizeObjectEntityPath(uploadURL);
    await objectStorageService.registerPendingUpload(objectPath, {
      ownerId: String(user.id),
      contentType: normalizedMime,
      size: numericSize,
    });
    res.json({
      uploadURL,
      objectPath,
      metadata: { name: safeName, size: numericSize, contentType: normalizedMime },
    });
  } catch (error: unknown) {
    console.error("Error generating presigned URL:", error);
    res.status(500).json({ error: "Failed to generate upload URL" });
  }
});

/**
 * GET /storage/objects/*
 * Serve uploaded private objects. Requires auth and ACL / ownership verification.
 */
router.get("/storage/objects/*path", requireAuth, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const rawSubpath = extractRawPath((req.params as Record<string, unknown>).path);
  const safeSubpath = sanitizeStorageSubpath(rawSubpath);
  if (!safeSubpath) {
    res.status(400).json({ error: "Invalid object path" });
    return;
  }

  const objectPath = `/objects/${safeSubpath}`;
  try {
    const file = await objectStorageService.getObjectEntityFile(objectPath);

    let allowed = isPrimaryAdmin(user);

    if (!allowed) {
      allowed = await objectStorageService.canAccessObjectEntity({
        userId: String(user.id),
        userRole: user.role,
        objectFile: file,
        requestedPermission: ObjectPermission.READ,
      });
    }

    if (!allowed) {
      const pending = await objectStorageService.getPendingUpload(objectPath);
      if (pending && pending.ownerId === String(user.id)) {
        allowed = true;
        // Persist private owner ACL on first read if not yet set
        setObjectAclPolicy(file, { owner: String(user.id), visibility: "private" }).catch(() => {});
      }
    }

    if (!allowed) {
      allowed = await canUserAccessDomainObject(user, objectPath);
    }

    if (!allowed) {
      res.status(404).json({ error: "Object not found" });
      return;
    }

    const response = await objectStorageService.downloadObject(file);
    const rawContentType = response.headers.get("Content-Type") ?? "application/octet-stream";
    const normalizedMime = rawContentType.split(";")[0].trim().toLowerCase();
    const isSafeMime = ALLOWED_UPLOAD_MIME_TYPES.has(normalizedMime);

    res.setHeader("Content-Type", isSafeMime ? rawContentType : "application/octet-stream");
    if (!isSafeMime) {
      res.setHeader("Content-Disposition", "attachment");
    }
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Cache-Control", "private, no-store");

    if (response.body) {
      const { Readable } = await import("stream");
      const readable = Readable.fromWeb(response.body as any);
      readable.pipe(res);
    } else {
      res.status(204).end();
    }
  } catch (error: unknown) {
    if (error instanceof ObjectNotFoundError) {
      res.status(404).json({ error: "Object not found" });
    } else {
      console.error("Error serving object:", error);
      res.status(500).json({ error: "Failed to serve object" });
    }
  }
});

/**
 * GET /storage/public-objects/*
 * Serve public assets — no auth required.
 */
router.get("/storage/public-objects/*path", async (req: Request, res: Response): Promise<void> => {
  const rawSubpath = extractRawPath((req.params as Record<string, unknown>).path);
  const safeSubpath = sanitizeStorageSubpath(rawSubpath);
  if (!safeSubpath) {
    res.status(400).json({ error: "Invalid object path" });
    return;
  }

  try {
    const file = await objectStorageService.searchPublicObject(safeSubpath);
    if (!file) {
      res.status(404).json({ error: "Public object not found" });
      return;
    }
    const response = await objectStorageService.downloadObject(file);
    const rawContentType = response.headers.get("Content-Type") ?? "application/octet-stream";
    const normalizedMime = rawContentType.split(";")[0].trim().toLowerCase();
    const isSafeMime = ALLOWED_UPLOAD_MIME_TYPES.has(normalizedMime);

    res.setHeader("Content-Type", isSafeMime ? rawContentType : "application/octet-stream");
    if (!isSafeMime) {
      res.setHeader("Content-Disposition", "attachment");
    }
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=86400");

    if (response.body) {
      const { Readable } = await import("stream");
      const readable = Readable.fromWeb(response.body as any);
      readable.pipe(res);
    } else {
      res.status(204).end();
    }
  } catch (error: unknown) {
    console.error("Error serving public object:", error);
    res.status(500).json({ error: "Failed to serve object" });
  }
});

export default router;
