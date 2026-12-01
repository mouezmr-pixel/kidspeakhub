import { Router, type Request, type Response } from "express";
import { db, schoolNewsTable, usersTable } from "@workspace/db";
import { desc, eq } from "drizzle-orm";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { isPrimaryAdmin } from "../lib/ownership";

const router = Router();

// schoolNewsTable has no branchId or audience columns — school-wide announcements
// readable by authenticated users with news access and writable only by admins.
const requireNewsRead = requireAccess({
  permission: "news",
});

const requireNewsWrite = requireAccess({
  roles: ["admin"],
  permission: "news",
});

// GET /api/news — authenticated users with news access, optional ?category= filter
router.get("/news", requireAuth, requireNewsRead, async (req: Request, res: Response) => {
  try {
    const { category } = req.query as { category?: string };

    const selectFields = {
      id: schoolNewsTable.id,
      title: schoolNewsTable.title,
      titleAr: schoolNewsTable.titleAr,
      content: schoolNewsTable.content,
      contentAr: schoolNewsTable.contentAr,
      imageUrl: schoolNewsTable.imageUrl,
      category: schoolNewsTable.category,
      authorId: schoolNewsTable.authorId,
      authorName: usersTable.name,
      createdAt: schoolNewsTable.createdAt,
    };

    const validCategories = ["school_update", "educational_tip", "event_gallery"];

    if (category && validCategories.includes(category)) {
      const items = await db
        .select(selectFields)
        .from(schoolNewsTable)
        .leftJoin(usersTable, eq(schoolNewsTable.authorId, usersTable.id))
        .where(eq(schoolNewsTable.category, category as any))
        .orderBy(desc(schoolNewsTable.createdAt));
      return void res.json(items);
    }

    const items = await db
      .select(selectFields)
      .from(schoolNewsTable)
      .leftJoin(usersTable, eq(schoolNewsTable.authorId, usersTable.id))
      .orderBy(desc(schoolNewsTable.createdAt));
    res.json(items);
  } catch {
    res.status(500).json({ error: "Failed to fetch news" });
  }
});

// POST /api/news — admin only
router.post("/news", requireAuth, requireNewsWrite, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  if (!isPrimaryAdmin(user) && user.branchId == null) {
    return void res.status(403).json({ error: "Forbidden" });
  }

  const { title, titleAr, content, contentAr, imageUrl, category } = req.body ?? {};
  if (typeof title !== "string" || !title.trim() || typeof content !== "string" || !content.trim()) {
    return void res.status(400).json({ error: "title and content are required" });
  }

  const validCategories = ["school_update", "educational_tip", "event_gallery"];
  const cat = validCategories.includes(category) ? category : "school_update";

  try {
    const [item] = await db
      .insert(schoolNewsTable)
      .values({
        title: title.trim(),
        titleAr: typeof titleAr === "string" && titleAr.trim() ? titleAr.trim() : null,
        content: content.trim(),
        contentAr: typeof contentAr === "string" && contentAr.trim() ? contentAr.trim() : null,
        imageUrl: typeof imageUrl === "string" && imageUrl.trim() ? imageUrl.trim() : null,
        category: cat,
        authorId: user.id,
      })
      .returning();
    res.status(201).json(item);
  } catch {
    res.status(500).json({ error: "Failed to create news" });
  }
});

// DELETE /api/news/:id — admin only
router.delete("/news/:id", requireAuth, requireNewsWrite, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  const id = Number.parseInt(req.params.id as string, 10);
  if (!Number.isInteger(id) || id <= 0) return void res.status(400).json({ error: "Invalid id" });

  try {
    const [existing] = await db
      .select({
        id: schoolNewsTable.id,
        authorId: schoolNewsTable.authorId,
        authorBranchId: usersTable.branchId,
      })
      .from(schoolNewsTable)
      .leftJoin(usersTable, eq(schoolNewsTable.authorId, usersTable.id))
      .where(eq(schoolNewsTable.id, id));

    if (!existing) {
      return void res.status(404).json({ error: "News item not found" });
    }

    if (!isPrimaryAdmin(user)) {
      if (user.branchId == null || (existing.authorId !== user.id && existing.authorBranchId !== user.branchId)) {
        return void res.status(404).json({ error: "News item not found" });
      }
    }

    await db.delete(schoolNewsTable).where(eq(schoolNewsTable.id, id));
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Failed to delete news" });
  }
});

export default router;
