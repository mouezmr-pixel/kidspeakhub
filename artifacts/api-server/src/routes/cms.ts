import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "@workspace/api-zod";
import { db } from "@workspace/db";
import { cmsSettings, customPages } from "@workspace/db/schema";
import { eq, inArray } from "drizzle-orm";
import { requireAuth, requireAccess } from "../middlewares/auth";
import { sanitizeCmsSettingPayload, sanitizePageContentValue } from "../lib/sanitizeHtml";

const router = Router();

const requireLandingCmsAccess = requireAccess({
  roles: ["admin", "branch_manager"],
  permission: "web_content",
});

const requireAdminCmsAccess = requireAccess({
  roles: ["admin"],
  permission: "web_content",
});

function requireCmsSettingKeyAccess(req: Request, res: Response, next: NextFunction): void {
  const rawKey = String(req.params.key ?? "");
  if (rawKey.startsWith("__")) {
    res.status(403).json({ error: "Internal settings keys are not accessible" });
    return;
  }
  const isLandingKey = rawKey === "landing_v3" || rawKey.startsWith("landing_");
  const middleware = isLandingKey ? requireLandingCmsAccess : requireAdminCmsAccess;
  middleware(req, res, next);
}

/**
 * Explicit allowlist of CMS settings keys actually read by the public site.
 * Internal keys (such as `__storage_upload:*`) and any unlisted keys are blocked.
 */
export const PUBLIC_CMS_SETTINGS_ALLOWLIST = new Set<string>([
  "landing_v3",
  "landing_v2",
  "programs_display_v1",
  "hero",
  "our_method",
]);

export function isPublicCmsSettingKeyAllowed(key: string): boolean {
  if (!key || key.startsWith("__")) return false;
  return PUBLIC_CMS_SETTINGS_ALLOWLIST.has(key);
}

const MAX_CMS_PAYLOAD_BYTES = 512 * 1024;
const CmsSettingKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[a-zA-Z0-9_-]+$/, "Invalid CMS setting key");
const CmsSettingBodySchema = z.union([
  z.record(z.string(), z.unknown()),
  z.array(z.unknown()),
]);

const PageSlugSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine((s) => !s.includes("..") && !s.includes("//") && !/\s/.test(s), "Invalid slug");

const CreateCustomPageSchema = z.object({
  titleEn: z.string().trim().min(1, "Title is required").max(200),
  titleAr: z.string().trim().max(200).optional(),
  slug: PageSlugSchema,
  contentEn: z.string().max(MAX_CMS_PAYLOAD_BYTES).optional(),
  contentAr: z.string().max(MAX_CMS_PAYLOAD_BYTES).optional(),
  status: z.enum(["draft", "published"]).optional(),
  showInNavbar: z.boolean().optional(),
  showInFooter: z.boolean().optional(),
});

const UpdateCustomPageSchema = CreateCustomPageSchema;

const UpdateCustomPagePartialSchema = z.object({
  titleEn: z.string().trim().min(1).max(200).optional(),
  titleAr: z.string().trim().max(200).optional(),
  contentEn: z.string().max(MAX_CMS_PAYLOAD_BYTES).optional(),
  contentAr: z.string().max(MAX_CMS_PAYLOAD_BYTES).optional(),
  status: z.enum(["draft", "published"]).optional(),
  showInNavbar: z.boolean().optional(),
  showInFooter: z.boolean().optional(),
});

function sanitizeCustomPageRecord<T extends { contentEn?: string | null; contentAr?: string | null }>(page: T): T {
  return {
    ...page,
    contentEn: sanitizePageContentValue(page.contentEn ?? ""),
    contentAr: sanitizePageContentValue(page.contentAr ?? ""),
  };
}

// ── PUBLIC: read CMS settings ────────────────────────────────────────────────
router.get("/public/cms/settings/:key", async (req, res) => {
  try {
    const key = String(req.params.key ?? "");
    if (!isPublicCmsSettingKeyAllowed(key)) {
      return res.status(404).json({ error: "CMS setting not found" });
    }
    const [row] = await db.select().from(cmsSettings).where(eq(cmsSettings.key, key));
    if (!row) return res.json({ key, data: null });
    const parsed = JSON.parse(row.valueJson);
    return res.json({ key, data: sanitizeCmsSettingPayload(key, parsed) });
  } catch {
    return res.status(500).json({ error: "Failed to fetch CMS setting" });
  }
});

// ── PUBLIC: list all allowlisted CMS settings keys ───────────────────────────
router.get("/public/cms/settings", async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(cmsSettings)
      .where(inArray(cmsSettings.key, [...PUBLIC_CMS_SETTINGS_ALLOWLIST]));
    const result: Record<string, unknown> = {};
    for (const row of rows) {
      if (!isPublicCmsSettingKeyAllowed(row.key)) continue;
      try {
        const parsed = JSON.parse(row.valueJson);
        result[row.key] = sanitizeCmsSettingPayload(row.key, parsed);
      } catch {
        result[row.key] = {};
      }
    }
    return res.json(result);
  } catch {
    return res.status(500).json({ error: "Failed to fetch CMS settings" });
  }
});

// ── PUBLIC: list published custom pages ──────────────────────────────────────
router.get("/public/pages", async (_req, res) => {
  try {
    const pages = await db.select().from(customPages).where(eq(customPages.status, "published"));
    return res.json(pages.map(sanitizeCustomPageRecord));
  } catch {
    return res.status(500).json({ error: "Failed to fetch pages" });
  }
});

// ── PUBLIC: get single published page by slug ─────────────────────────────────
router.get("/public/pages/:slug", async (req, res) => {
  try {
    const { slug } = req.params;
    const [page] = await db.select().from(customPages).where(eq(customPages.slug, slug));
    if (!page || page.status !== "published") return res.status(404).json({ error: "Page not found" });
    return res.json(sanitizeCustomPageRecord(page));
  } catch {
    return res.status(500).json({ error: "Failed to fetch page" });
  }
});

// ── ADMIN: upsert a CMS setting ──────────────────────────────────────────────
// Most CMS keys are admin-only. Exception: `landing_*` keys can also be
// edited by branch_manager (and custom roles holding `web_content`).
router.put(
  "/admin/cms/settings/:key",
  requireAuth,
  requireCmsSettingKeyAccess,
  async (req, res) => {
    try {
      const rawKey = String(req.params.key ?? "");
      if (rawKey.startsWith("__")) {
        return res.status(403).json({ error: "Internal settings keys cannot be modified" });
      }
      const keyResult = CmsSettingKeySchema.safeParse(rawKey);
      if (!keyResult.success) {
        return res.status(400).json({ error: "Invalid CMS setting key" });
      }
      const key = keyResult.data;

      const parsedBody = CmsSettingBodySchema.safeParse(req.body);
      if (!parsedBody.success) {
        return res.status(400).json({ error: "Invalid CMS settings payload" });
      }

      const sanitized = sanitizeCmsSettingPayload(key, parsedBody.data);
      const valueJson = JSON.stringify(sanitized);
      if (Buffer.byteLength(valueJson, "utf8") > MAX_CMS_PAYLOAD_BYTES) {
        return res.status(400).json({ error: "CMS settings payload is too large" });
      }

      const existing = await db.select().from(cmsSettings).where(eq(cmsSettings.key, key));
      if (existing.length > 0) {
        await db.update(cmsSettings)
          .set({ valueJson, updatedAt: new Date() })
          .where(eq(cmsSettings.key, key));
      } else {
        await db.insert(cmsSettings).values({ key, valueJson });
      }
      return res.json({ success: true });
    } catch {
      return res.status(500).json({ error: "Failed to save CMS setting" });
    }
  },
);

// ── ADMIN: read a CMS setting (for the editor UI) ────────────────────────────
router.get(
  "/admin/cms/settings/:key",
  requireAuth,
  requireCmsSettingKeyAccess,
  async (req, res) => {
    try {
      const rawKey = String(req.params.key ?? "");
      if (rawKey.startsWith("__")) {
        return res.status(403).json({ error: "Internal settings keys are not accessible" });
      }
      const keyResult = CmsSettingKeySchema.safeParse(rawKey);
      if (!keyResult.success) {
        return res.status(400).json({ error: "Invalid CMS setting key" });
      }
      const key = keyResult.data;

      const [row] = await db.select().from(cmsSettings).where(eq(cmsSettings.key, key));
      if (!row) return res.json({ key, data: null });
      try {
        return res.json({ key, data: JSON.parse(row.valueJson) });
      } catch {
        return res.json({ key, data: null });
      }
    } catch {
      return res.status(500).json({ error: "Failed to fetch CMS setting" });
    }
  },
);

// ── ADMIN: list all custom pages ─────────────────────────────────────────────
router.get("/admin/cms/pages", requireAuth, requireAdminCmsAccess, async (_req, res) => {
  try {
    const pages = await db.select().from(customPages).orderBy(customPages.createdAt);
    return res.json(pages);
  } catch {
    return res.status(500).json({ error: "Failed to fetch pages" });
  }
});

// ── ADMIN: create a custom page ──────────────────────────────────────────────
router.post("/admin/cms/pages", requireAuth, requireAdminCmsAccess, async (req, res) => {
  try {
    const parsed = CreateCustomPageSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid page data" });
    }
    const { titleEn, titleAr, slug, contentEn, contentAr, status, showInNavbar, showInFooter } = parsed.data;
    const cleanSlug = slug.startsWith("/") ? slug : `/${slug}`;
    const existing = await db.select().from(customPages).where(eq(customPages.slug, cleanSlug));
    if (existing.length > 0) return res.status(409).json({ error: "A page with this slug already exists" });
    const [page] = await db.insert(customPages).values({
      titleEn,
      titleAr: titleAr ?? "",
      slug: cleanSlug,
      contentEn: sanitizePageContentValue(contentEn ?? ""),
      contentAr: sanitizePageContentValue(contentAr ?? ""),
      status: status ?? "draft",
      showInNavbar: showInNavbar ?? false,
      showInFooter: showInFooter ?? false,
    }).returning();
    return res.status(201).json(page);
  } catch {
    return res.status(500).json({ error: "Failed to create page" });
  }
});

// ── ADMIN: update a custom page ──────────────────────────────────────────────
router.put("/admin/cms/pages/:id", requireAuth, requireAdminCmsAccess, async (req, res) => {
  try {
    const id = Number.parseInt((req.params.id as string), 10);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid ID" });
    const parsed = UpdateCustomPageSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid page data" });
    }
    const { titleEn, titleAr, slug, contentEn, contentAr, status, showInNavbar, showInFooter } = parsed.data;
    const cleanSlug = slug.startsWith("/") ? slug : `/${slug}`;
    const existing = await db.select().from(customPages).where(eq(customPages.slug, cleanSlug));
    if (existing.length > 0 && existing[0].id !== id) return res.status(409).json({ error: "A page with this slug already exists" });
    const [updated] = await db.update(customPages).set({
      titleEn,
      titleAr: titleAr ?? "",
      slug: cleanSlug,
      contentEn: sanitizePageContentValue(contentEn ?? ""),
      contentAr: sanitizePageContentValue(contentAr ?? ""),
      status: status ?? "draft",
      showInNavbar: showInNavbar ?? false,
      showInFooter: showInFooter ?? false,
      updatedAt: new Date(),
    }).where(eq(customPages.id, id)).returning();
    if (!updated) return res.status(404).json({ error: "Page not found" });
    return res.json(updated);
  } catch {
    return res.status(500).json({ error: "Failed to update page" });
  }
});

// ── ADMIN: delete a custom page ──────────────────────────────────────────────
router.delete("/admin/cms/pages/:id", requireAuth, requireAdminCmsAccess, async (req, res) => {
  try {
    const id = Number.parseInt((req.params.id as string), 10);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid ID" });
    const [deleted] = await db.delete(customPages).where(eq(customPages.id, id)).returning({ id: customPages.id });
    if (!deleted) return res.status(404).json({ error: "Page not found" });
    return res.json({ success: true });
  } catch {
    return res.status(500).json({ error: "Failed to delete page" });
  }
});

// ── ADMIN: /admin/pages aliases (used by page builder UI) ─────────────────────
router.get("/admin/pages", requireAuth, requireAdminCmsAccess, async (_req, res) => {
  try {
    const pages = await db.select().from(customPages).orderBy(customPages.createdAt);
    return res.json(pages);
  } catch {
    return res.status(500).json({ error: "Failed to fetch pages" });
  }
});

router.post("/admin/pages", requireAuth, requireAdminCmsAccess, async (req, res) => {
  try {
    const parsed = CreateCustomPageSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "titleEn and slug required" });
    }
    const { titleEn, titleAr, slug, contentEn, contentAr, status, showInNavbar, showInFooter } = parsed.data;
    const cleanSlug = slug.startsWith("/") ? slug : `/${slug}`;
    const existing = await db.select().from(customPages).where(eq(customPages.slug, cleanSlug));
    if (existing.length > 0) return res.status(409).json({ error: "Slug already exists" });
    const [page] = await db.insert(customPages).values({
      titleEn,
      titleAr: titleAr ?? titleEn,
      slug: cleanSlug,
      contentEn: sanitizePageContentValue(contentEn ?? ""),
      contentAr: sanitizePageContentValue(contentAr ?? ""),
      status: status ?? "draft",
      showInNavbar: showInNavbar ?? false,
      showInFooter: showInFooter ?? false,
    }).returning();
    return res.json(page);
  } catch {
    return res.status(500).json({ error: "Failed to create page" });
  }
});

router.put("/admin/pages/:id", requireAuth, requireAdminCmsAccess, async (req, res) => {
  try {
    const id = Number.parseInt((req.params.id as string), 10);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid ID" });
    const parsed = UpdateCustomPagePartialSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid page update" });
    }
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    const { titleEn, titleAr, contentEn, contentAr, status, showInNavbar, showInFooter } = parsed.data;
    if (titleEn !== undefined) updates.titleEn = titleEn;
    if (titleAr !== undefined) updates.titleAr = titleAr;
    if (contentEn !== undefined) updates.contentEn = sanitizePageContentValue(contentEn);
    if (contentAr !== undefined) updates.contentAr = sanitizePageContentValue(contentAr);
    if (status !== undefined) updates.status = status;
    if (showInNavbar !== undefined) updates.showInNavbar = showInNavbar;
    if (showInFooter !== undefined) updates.showInFooter = showInFooter;
    const [updated] = await db.update(customPages).set(updates).where(eq(customPages.id, id)).returning();
    if (!updated) return res.status(404).json({ error: "Page not found" });
    return res.json(updated);
  } catch {
    return res.status(500).json({ error: "Failed to update page" });
  }
});

router.delete("/admin/pages/:id", requireAuth, requireAdminCmsAccess, async (req, res) => {
  try {
    const id = Number.parseInt((req.params.id as string), 10);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid ID" });
    const [deleted] = await db.delete(customPages).where(eq(customPages.id, id)).returning({ id: customPages.id });
    if (!deleted) return res.status(404).json({ error: "Page not found" });
    return res.json({ message: "Deleted" });
  } catch {
    return res.status(500).json({ error: "Failed to delete page" });
  }
});

export default router;
