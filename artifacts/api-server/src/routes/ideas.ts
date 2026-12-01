import { Router, type Request, type Response } from "express";
import { db, ideasTable, usersTable } from "@workspace/db";
import { and, desc, eq, or } from "drizzle-orm";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { isPrimaryAdmin } from "../lib/ownership";

const router = Router();

const requireIdeasReadOrSubmit = requireAccess({
  permission: "idea_box",
});

const requireIdeasAdmin = requireAccess({
  roles: ["admin"],
  permission: "idea_box",
});

// GET /api/ideas — own ideas for users; all ideas for primary admin; branch ideas for branch-scoped admin
router.get("/ideas", requireAuth, requireIdeasReadOrSubmit, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  try {
    let whereCond: any;
    if (isPrimaryAdmin(user)) {
      whereCond = undefined;
    } else if (user.role === "admin") {
      if (user.branchId == null) {
        whereCond = eq(ideasTable.submittedBy, user.id);
      } else {
        whereCond = or(eq(ideasTable.submittedBy, user.id), eq(usersTable.branchId, user.branchId));
      }
    } else {
      whereCond = eq(ideasTable.submittedBy, user.id);
    }

    const rows = await db
      .select({
        id: ideasTable.id,
        title: ideasTable.title,
        description: ideasTable.description,
        category: ideasTable.category,
        status: ideasTable.status,
        attachmentUrl: ideasTable.attachmentUrl,
        attachmentType: ideasTable.attachmentType,
        adminFeedback: ideasTable.adminFeedback,
        adminFeedbackAr: ideasTable.adminFeedbackAr,
        submittedBy: ideasTable.submittedBy,
        submitterName: usersTable.name,
        submitterRole: usersTable.role,
        createdAt: ideasTable.createdAt,
        updatedAt: ideasTable.updatedAt,
      })
      .from(ideasTable)
      .leftJoin(usersTable, eq(ideasTable.submittedBy, usersTable.id))
      .where(whereCond)
      .orderBy(desc(ideasTable.createdAt));

    res.json(rows);
  } catch {
    res.status(500).json({ error: "Failed to fetch ideas" });
  }
});

// GET /api/ideas/new-count
router.get("/ideas/new-count", requireAuth, requireIdeasReadOrSubmit, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  try {
    if (isPrimaryAdmin(user)) {
      const rows = await db
        .select({ id: ideasTable.id })
        .from(ideasTable)
        .where(eq(ideasTable.status, "under_review"));
      res.json({ count: rows.length });
      return;
    }

    if (user.role === "admin") {
      if (user.branchId == null) {
        res.json({ count: 0 });
        return;
      }
      const rows = await db
        .select({ id: ideasTable.id })
        .from(ideasTable)
        .leftJoin(usersTable, eq(ideasTable.submittedBy, usersTable.id))
        .where(
          and(
            eq(ideasTable.status, "under_review"),
            or(eq(ideasTable.submittedBy, user.id), eq(usersTable.branchId, user.branchId)),
          ),
        );
      res.json({ count: rows.length });
      return;
    }

    const rows = await db
      .select({ id: ideasTable.id })
      .from(ideasTable)
      .where(and(eq(ideasTable.submittedBy, user.id), eq(ideasTable.status, "approved")));
    res.json({ count: rows.length });
  } catch {
    res.status(500).json({ error: "Failed to fetch count" });
  }
});

// POST /api/ideas — authenticated users with idea_box access can submit
router.post("/ideas", requireAuth, requireIdeasReadOrSubmit, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  const { title, description, category, attachmentUrl, attachmentType } = req.body ?? {};

  if (typeof title !== "string" || !title.trim() || typeof description !== "string" || !description.trim() || !category) {
    return void res.status(400).json({ error: "title, description, category are required" });
  }

  const validCategories = ["marketing_idea", "educational_activity", "system_improvement", "event_suggestion"];
  if (!validCategories.includes(category)) {
    return void res.status(400).json({ error: "Invalid category" });
  }

  try {
    const [idea] = await db
      .insert(ideasTable)
      .values({
        title: title.trim(),
        description: description.trim(),
        category,
        attachmentUrl: attachmentUrl || null,
        attachmentType: attachmentType || null,
        submittedBy: user.id,
      })
      .returning();

    res.status(201).json(idea);
  } catch {
    res.status(500).json({ error: "Failed to submit idea" });
  }
});

async function getAccessibleIdea(user: AuthUser, id: number) {
  const [row] = await db
    .select({
      idea: ideasTable,
      submitterBranchId: usersTable.branchId,
    })
    .from(ideasTable)
    .leftJoin(usersTable, eq(ideasTable.submittedBy, usersTable.id))
    .where(eq(ideasTable.id, id));

  if (!row) return null;
  if (isPrimaryAdmin(user)) return row.idea;
  if (user.branchId == null) return null;
  if (row.idea.submittedBy === user.id || row.submitterBranchId === user.branchId) {
    return row.idea;
  }
  return null;
}

// PATCH /api/ideas/:id — admin: update status or leave feedback
router.patch("/ideas/:id", requireAuth, requireIdeasAdmin, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  const id = Number.parseInt(req.params.id as string, 10);
  if (!Number.isInteger(id) || id <= 0) return void res.status(400).json({ error: "Invalid id" });

  const existing = await getAccessibleIdea(user, id);
  if (!existing) return void res.status(404).json({ error: "Idea not found" });

  const validStatuses = ["under_review", "approved", "done", "archived"];
  const { status, adminFeedback, adminFeedbackAr } = req.body ?? {};

  if (status && !validStatuses.includes(status)) {
    return void res.status(400).json({ error: "Invalid status" });
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (status !== undefined) updates.status = status;
  if (adminFeedback !== undefined) updates.adminFeedback = adminFeedback;
  if (adminFeedbackAr !== undefined) updates.adminFeedbackAr = adminFeedbackAr;
  updates.reviewedBy = user.id;

  try {
    const [updated] = await db
      .update(ideasTable)
      .set(updates)
      .where(eq(ideasTable.id, id))
      .returning();

    if (!updated) return void res.status(404).json({ error: "Idea not found" });
    res.json(updated);
  } catch {
    res.status(500).json({ error: "Failed to update idea" });
  }
});

// DELETE /api/ideas/:id — admin only
router.delete("/ideas/:id", requireAuth, requireIdeasAdmin, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  const id = Number.parseInt(req.params.id as string, 10);
  if (!Number.isInteger(id) || id <= 0) return void res.status(400).json({ error: "Invalid id" });

  const existing = await getAccessibleIdea(user, id);
  if (!existing) return void res.status(404).json({ error: "Idea not found" });

  try {
    await db.delete(ideasTable).where(eq(ideasTable.id, id));
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Failed to delete idea" });
  }
});

export default router;
