import { Router, type Request, type Response } from "express";
import { eq, desc, count, and, sql, isNull } from "drizzle-orm";
import {
  db,
  campaignsTable,
  leadsTable,
  usersTable,
  campaignExpensesTable,
  levelsTable,
  studentsTable,
  paymentsTable,
  marketingEnrollmentRequestsTable,
  branchesTable,
} from "@workspace/db";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { isPrimaryAdmin, resolveBranchIdForWrite } from "../lib/ownership";
import { createRateLimitMiddleware, createPhoneRateLimitMiddleware } from "../lib/rateLimit";

const router = Router();

const requireMarketingRead = requireAccess({
  roles: ["admin", "accountant"],
  permission: "marketing_hub",
});
const requireMarketingAdmin = requireAccess({
  roles: ["admin"],
  permission: "marketing_hub",
});
const requireMarketingFinance = requireAccess({
  roles: ["admin", "accountant"],
  permission: "marketing_hub",
});

const campaignSubmitRateLimiter = createRateLimitMiddleware({
  windowMs: 15 * 60_000,
  max: 30,
  keyPrefix: "campaign-submit",
  message: "Too many submissions. Please try again later.",
});
const campaignSubmitPhoneRateLimiter = createPhoneRateLimitMiddleware({
  windowMs: 60 * 60_000,
  max: 3,
  keyPrefix: "campaign-submit-phone",
  message: "Too many submissions for this phone number. Please try again later.",
});

// ── Helpers ────────────────────────────────────────────────────────────────────

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80);
}

function parsePositiveInt(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  const n = Number.parseInt(String(raw), 10);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function validateBranchExists(branchId: number): Promise<boolean> {
  const [branch] = await db
    .select({ id: branchesTable.id })
    .from(branchesTable)
    .where(eq(branchesTable.id, branchId));
  return Boolean(branch);
}

async function getAccessibleCampaign(user: AuthUser, campaignId: number) {
  const [campaign] = await db
    .select()
    .from(campaignsTable)
    .where(eq(campaignsTable.id, campaignId));
  if (!campaign) return null;
  if (isPrimaryAdmin(user)) return campaign;
  if (user.branchId == null || campaign.branchId !== user.branchId) return null;
  return campaign;
}

async function getAccessibleLead(user: AuthUser, leadId: number) {
  const [lead] = await db.select().from(leadsTable).where(eq(leadsTable.id, leadId));
  if (!lead) return null;
  if (isPrimaryAdmin(user)) return lead;
  if (user.branchId == null) return null;

  if (lead.campaignId != null) {
    const campaign = await getAccessibleCampaign(user, lead.campaignId);
    return campaign ? lead : null;
  }

  // Standalone lead (no branchId column): restrict to self or same-branch assignee
  if (lead.assignedTo === user.id) return lead;
  if (lead.assignedTo != null) {
    const [assignee] = await db
      .select({ branchId: usersTable.branchId })
      .from(usersTable)
      .where(eq(usersTable.id, lead.assignedTo));
    if (assignee && assignee.branchId === user.branchId) return lead;
  }
  return null;
}

async function resolveAssigneeForBranch(
  user: AuthUser,
  rawAssignedTo: unknown,
  branchId: number | null,
): Promise<{ ok: true; value: number | null } | { ok: false; status: number; error: string }> {
  if (rawAssignedTo === undefined || rawAssignedTo === null || rawAssignedTo === "") {
    return { ok: true, value: null };
  }
  const parsed = parsePositiveInt(rawAssignedTo);
  if (!parsed) {
    return { ok: false, status: 400, error: "Invalid assignedTo" };
  }
  const [target] = await db
    .select({ id: usersTable.id, branchId: usersTable.branchId })
    .from(usersTable)
    .where(eq(usersTable.id, parsed));
  if (!target) {
    return { ok: false, status: 404, error: "Assignee user not found" };
  }
  if (!isPrimaryAdmin(user) && branchId != null && target.branchId !== branchId) {
    return { ok: false, status: 404, error: "Assignee user not found" };
  }
  return { ok: true, value: target.id };
}

async function enrichCampaign(c: typeof campaignsTable.$inferSelect) {
  const [stats] = await db
    .select({
      total: count(),
      newCount: sql<number>`SUM(CASE WHEN ${leadsTable.status} = 'new' THEN 1 ELSE 0 END)`,
      registeredCount: sql<number>`SUM(CASE WHEN ${leadsTable.status} = 'registered' THEN 1 ELSE 0 END)`,
    })
    .from(leadsTable)
    .where(eq(leadsTable.campaignId, c.id));

  let assignee = null;
  if (c.assignedTo) {
    const [u] = await db
      .select({ id: usersTable.id, name: usersTable.name })
      .from(usersTable)
      .where(eq(usersTable.id, c.assignedTo));
    assignee = u ?? null;
  }

  return {
    ...c,
    leadsCount: stats?.total ?? 0,
    newLeadsCount: stats?.newCount ?? 0,
    registeredCount: stats?.registeredCount ?? 0,
    conversionRate:
      stats && stats.total > 0
        ? Math.round(((stats.registeredCount ?? 0) / stats.total) * 100)
        : null,
    assignee,
  };
}

// ── LIST campaigns ─────────────────────────────────────────────────────────────
router.get("/campaigns", requireAuth, requireMarketingRead, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;

  if (!isPrimaryAdmin(user) && user.branchId == null) {
    return void res.json([]);
  }

  const rows = isPrimaryAdmin(user)
    ? await db.select().from(campaignsTable).orderBy(desc(campaignsTable.createdAt))
    : await db
        .select()
        .from(campaignsTable)
        .where(eq(campaignsTable.branchId, user.branchId!))
        .orderBy(desc(campaignsTable.createdAt));

  const enriched = await Promise.all(rows.map(enrichCampaign));
  res.json(enriched);
});

// ── GET single campaign ────────────────────────────────────────────────────────
router.get("/campaigns/:id", requireAuth, requireMarketingRead, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  const id = parsePositiveInt(req.params.id);
  if (!id) return void res.status(400).json({ error: "Invalid id" });

  const c = await getAccessibleCampaign(user, id);
  if (!c) return void res.status(404).json({ error: "Campaign not found" });

  res.json(await enrichCampaign(c));
});

// ── CREATE campaign ────────────────────────────────────────────────────────────
router.post("/campaigns", requireAuth, requireMarketingAdmin, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  if (!isPrimaryAdmin(user) && user.branchId == null) {
    return void res.status(403).json({ error: "Branch assignment required" });
  }

  const {
    name, nameAr, type, startDate, endDate, ctaType,
    whatsappNumber, description, descriptionAr, branchId, assignedTo,
    landingPageEnabled, landingPageTitle, landingPageSubtitle, landingPageColor,
    heroTitleEn, heroTitleAr, heroSubtitleEn, heroSubtitleAr, heroImage,
    ctaTextEn, ctaTextAr, benefits, testimonials, accentColor, videoUrl,
  } = req.body ?? {};

  if (!name || typeof name !== "string" || !nameAr || typeof nameAr !== "string" || !startDate || !endDate) {
    return void res.status(400).json({ error: "name, nameAr, startDate, endDate are required" });
  }

  let requestedBranchId: number | null = null;
  if (branchId !== undefined && branchId !== null && branchId !== "") {
    requestedBranchId = parsePositiveInt(branchId);
    if (!requestedBranchId) {
      return void res.status(400).json({ error: "Invalid branchId" });
    }
    if (!isPrimaryAdmin(user) && requestedBranchId !== user.branchId) {
      return void res.status(403).json({ error: "Cannot create campaign for another branch" });
    }
  }

  const resolvedBranchId = await resolveBranchIdForWrite(user, requestedBranchId);
  if (!isPrimaryAdmin(user) && resolvedBranchId == null) {
    return void res.status(403).json({ error: "Branch assignment required" });
  }
  if (resolvedBranchId != null && !(await validateBranchExists(resolvedBranchId))) {
    return void res.status(400).json({ error: "Branch not found" });
  }

  const assigneeCheck = await resolveAssigneeForBranch(user, assignedTo, resolvedBranchId);
  if (!assigneeCheck.ok) {
    return void res.status(assigneeCheck.status).json({ error: assigneeCheck.error });
  }

  let slug = slugify(name);
  if (!slug) slug = `campaign-${Date.now()}`;
  const existing = await db
    .select({ id: campaignsTable.id })
    .from(campaignsTable)
    .where(eq(campaignsTable.slug, slug));
  if (existing.length > 0) slug = `${slug}-${Date.now()}`;

  const [campaign] = await db
    .insert(campaignsTable)
    .values({
      name: name.trim(),
      nameAr: nameAr.trim(),
      type: type ?? "custom",
      status: "active",
      startDate,
      endDate,
      ctaType: ctaType ?? "form",
      whatsappNumber: whatsappNumber ?? null,
      description: description ?? null,
      descriptionAr: descriptionAr ?? null,
      slug,
      branchId: resolvedBranchId,
      assignedTo: assigneeCheck.value,
      createdBy: user.id,
      landingPageEnabled: landingPageEnabled ?? false,
      landingPageTitle: landingPageTitle ?? null,
      landingPageSubtitle: landingPageSubtitle ?? null,
      landingPageColor: landingPageColor ?? "#1B2E8F",
      heroTitleEn: heroTitleEn ?? null,
      heroTitleAr: heroTitleAr ?? null,
      heroSubtitleEn: heroSubtitleEn ?? null,
      heroSubtitleAr: heroSubtitleAr ?? null,
      heroImage: heroImage ?? null,
      ctaTextEn: ctaTextEn ?? null,
      ctaTextAr: ctaTextAr ?? null,
      benefits: benefits ?? null,
      testimonials: testimonials ?? null,
      accentColor: accentColor ?? "#F5A600",
      videoUrl: videoUrl ?? null,
    })
    .returning();

  res.status(201).json(await enrichCampaign(campaign));
});

// ── UPDATE campaign ────────────────────────────────────────────────────────────
router.put("/campaigns/:id", requireAuth, requireMarketingAdmin, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  const id = parsePositiveInt(req.params.id);
  if (!id) return void res.status(400).json({ error: "Invalid id" });

  const existing = await getAccessibleCampaign(user, id);
  if (!existing) return void res.status(404).json({ error: "Campaign not found" });

  const {
    name, nameAr, type, status, startDate, endDate, ctaType,
    whatsappNumber, description, descriptionAr, branchId, assignedTo,
    landingPageEnabled, landingPageTitle, landingPageSubtitle, landingPageColor,
    heroTitleEn, heroTitleAr, heroSubtitleEn, heroSubtitleAr, heroImage,
    ctaTextEn, ctaTextAr, benefits, testimonials, accentColor, videoUrl,
  } = req.body ?? {};

  const updates: Record<string, unknown> = {};
  if (name !== undefined && typeof name === "string") updates.name = name.trim();
  if (nameAr !== undefined && typeof name === "string") updates.nameAr = nameAr.trim();
  if (type !== undefined) updates.type = type;
  if (status !== undefined) updates.status = status;
  if (startDate !== undefined) updates.startDate = startDate;
  if (endDate !== undefined) updates.endDate = endDate;
  if (ctaType !== undefined) updates.ctaType = ctaType;
  if (whatsappNumber !== undefined) updates.whatsappNumber = whatsappNumber || null;
  if (description !== undefined) updates.description = description || null;
  if (descriptionAr !== undefined) updates.descriptionAr = descriptionAr || null;

  let nextBranchId = existing.branchId ?? null;
  if (branchId !== undefined) {
    if (branchId === null || branchId === "") {
      if (!isPrimaryAdmin(user)) {
        return void res.status(403).json({ error: "Cannot clear branch assignment" });
      }
      nextBranchId = null;
      updates.branchId = null;
    } else {
      const parsedBranch = parsePositiveInt(branchId);
      if (!parsedBranch) return void res.status(400).json({ error: "Invalid branchId" });
      if (!isPrimaryAdmin(user) && parsedBranch !== user.branchId) {
        return void res.status(403).json({ error: "Cannot move campaign to another branch" });
      }
      if (!(await validateBranchExists(parsedBranch))) {
        return void res.status(400).json({ error: "Branch not found" });
      }
      nextBranchId = parsedBranch;
      updates.branchId = parsedBranch;
    }
  }

  if (assignedTo !== undefined) {
    const assigneeCheck = await resolveAssigneeForBranch(user, assignedTo, nextBranchId);
    if (!assigneeCheck.ok) {
      return void res.status(assigneeCheck.status).json({ error: assigneeCheck.error });
    }
    updates.assignedTo = assigneeCheck.value;
  }

  if (landingPageEnabled !== undefined) updates.landingPageEnabled = landingPageEnabled;
  if (landingPageTitle !== undefined) updates.landingPageTitle = landingPageTitle || null;
  if (landingPageSubtitle !== undefined) updates.landingPageSubtitle = landingPageSubtitle || null;
  if (landingPageColor !== undefined) updates.landingPageColor = landingPageColor || "#1B2E8F";
  if (heroTitleEn !== undefined) updates.heroTitleEn = heroTitleEn || null;
  if (heroTitleAr !== undefined) updates.heroTitleAr = heroTitleAr || null;
  if (heroSubtitleEn !== undefined) updates.heroSubtitleEn = heroSubtitleEn || null;
  if (heroSubtitleAr !== undefined) updates.heroSubtitleAr = heroSubtitleAr || null;
  if (heroImage !== undefined) updates.heroImage = heroImage || null;
  if (ctaTextEn !== undefined) updates.ctaTextEn = ctaTextEn || null;
  if (ctaTextAr !== undefined) updates.ctaTextAr = ctaTextAr || null;
  if (benefits !== undefined) updates.benefits = benefits;
  if (testimonials !== undefined) updates.testimonials = testimonials;
  if (accentColor !== undefined) updates.accentColor = accentColor || "#F5A600";
  if (videoUrl !== undefined) updates.videoUrl = videoUrl || null;

  if (Object.keys(updates).length === 0) {
    return void res.json(await enrichCampaign(existing));
  }

  const [updated] = await db
    .update(campaignsTable)
    .set(updates)
    .where(eq(campaignsTable.id, id))
    .returning();

  if (!updated) return void res.status(404).json({ error: "Campaign not found" });
  res.json(await enrichCampaign(updated));
});

// ── DELETE campaign ────────────────────────────────────────────────────────────
router.delete("/campaigns/:id", requireAuth, requireMarketingAdmin, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  const id = parsePositiveInt(req.params.id);
  if (!id) return void res.status(400).json({ error: "Invalid id" });

  const existing = await getAccessibleCampaign(user, id);
  if (!existing) return void res.status(404).json({ error: "Campaign not found" });

  await db.delete(campaignsTable).where(eq(campaignsTable.id, id));
  res.json({ message: "Deleted" });
});

// ── LIST leads for a campaign ──────────────────────────────────────────────────
router.get("/campaigns/:id/leads", requireAuth, requireMarketingRead, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  const campaignId = parsePositiveInt(req.params.id);
  if (!campaignId) return void res.status(400).json({ error: "Invalid id" });

  const campaign = await getAccessibleCampaign(user, campaignId);
  if (!campaign) return void res.status(404).json({ error: "Campaign not found" });

  const leads = await db
    .select({
      id: leadsTable.id,
      campaignId: leadsTable.campaignId,
      parentName: leadsTable.parentName,
      parentPhone: leadsTable.parentPhone,
      parentEmail: leadsTable.parentEmail,
      childName: leadsTable.childName,
      childAge: leadsTable.childAge,
      preferredLevel: leadsTable.preferredLevel,
      source: leadsTable.source,
      status: leadsTable.status,
      notes: leadsTable.notes,
      followUpDate: leadsTable.followUpDate,
      createdAt: leadsTable.createdAt,
      updatedAt: leadsTable.updatedAt,
      assigneeName: usersTable.name,
    })
    .from(leadsTable)
    .leftJoin(usersTable, eq(leadsTable.assignedTo, usersTable.id))
    .where(eq(leadsTable.campaignId, campaignId))
    .orderBy(desc(leadsTable.createdAt));

  res.json(leads);
});

// ── LIST standalone leads (no campaign) ───────────────────────────────────────
router.get("/leads", requireAuth, requireMarketingRead, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;

  if (!isPrimaryAdmin(user) && user.branchId == null) {
    return void res.json([]);
  }

  const leads = await db
    .select({
      id: leadsTable.id,
      campaignId: leadsTable.campaignId,
      parentName: leadsTable.parentName,
      parentPhone: leadsTable.parentPhone,
      parentEmail: leadsTable.parentEmail,
      childName: leadsTable.childName,
      childAge: leadsTable.childAge,
      preferredLevel: leadsTable.preferredLevel,
      source: leadsTable.source,
      status: leadsTable.status,
      notes: leadsTable.notes,
      followUpDate: leadsTable.followUpDate,
      createdAt: leadsTable.createdAt,
      updatedAt: leadsTable.updatedAt,
      assignedTo: leadsTable.assignedTo,
      assigneeName: usersTable.name,
      assigneeBranchId: usersTable.branchId,
    })
    .from(leadsTable)
    .leftJoin(usersTable, eq(leadsTable.assignedTo, usersTable.id))
    .where(isNull(leadsTable.campaignId))
    .orderBy(desc(leadsTable.createdAt));

  const visible = isPrimaryAdmin(user)
    ? leads
    : leads.filter((l) => l.assignedTo === user.id || l.assigneeBranchId === user.branchId);

  res.json(visible.map(({ assignedTo: _a, assigneeBranchId: _b, ...rest }) => rest));
});

// ── ADD standalone lead ────────────────────────────────────────────────────────
router.post("/leads", requireAuth, requireMarketingRead, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  if (!isPrimaryAdmin(user) && user.branchId == null) {
    return void res.status(403).json({ error: "Branch assignment required" });
  }

  const {
    parentName, parentPhone, parentEmail, childName, childAge,
    preferredLevel, source, notes, followUpDate, assignedTo,
  } = req.body ?? {};
  if (!parentName || typeof parentName !== "string" || !parentPhone || typeof parentPhone !== "string" || !childName || typeof childName !== "string") {
    return void res.status(400).json({ error: "parentName, parentPhone, childName required" });
  }

  let resolvedAssignedTo: number | null = isPrimaryAdmin(user) ? null : user.id;
  if (assignedTo !== undefined && assignedTo !== null && assignedTo !== "") {
    const assigneeCheck = await resolveAssigneeForBranch(user, assignedTo, user.branchId ?? null);
    if (!assigneeCheck.ok) {
      return void res.status(assigneeCheck.status).json({ error: assigneeCheck.error });
    }
    resolvedAssignedTo = assigneeCheck.value;
  }

  const [lead] = await db
    .insert(leadsTable)
    .values({
      campaignId: null,
      parentName: parentName.trim(),
      parentPhone: parentPhone.trim(),
      parentEmail: parentEmail ?? null,
      childName: childName.trim(),
      childAge: childAge ?? null,
      preferredLevel: preferredLevel ?? null,
      source: source ?? "call",
      status: "new",
      assignedTo: resolvedAssignedTo,
      notes: notes ?? null,
      followUpDate: followUpDate ?? null,
    })
    .returning();

  res.status(201).json(lead);
});

// ── PUBLIC submit form (no auth) ───────────────────────────────────────────────
router.post("/campaigns/:slug/submit", campaignSubmitRateLimiter, campaignSubmitPhoneRateLimiter, async (req: Request, res: Response) => {
  const { slug } = req.params;

  const [campaign] = await db
    .select()
    .from(campaignsTable)
    .where(and(eq(campaignsTable.slug, slug as string), eq(campaignsTable.status, "active")));

  if (!campaign) return void res.status(404).json({ error: "Campaign not found or inactive" });

  const { parentName, parentPhone, parentEmail, childName, childAge, preferredLevel, notes } = req.body ?? {};
  if (!parentName || typeof parentName !== "string" || !parentPhone || typeof parentPhone !== "string" || !childName || typeof childName !== "string") {
    return void res.status(400).json({ error: "parentName, parentPhone, childName are required" });
  }

  const [lead] = await db
    .insert(leadsTable)
    .values({
      campaignId: campaign.id,
      parentName: parentName.trim(),
      parentPhone: parentPhone.trim(),
      parentEmail: parentEmail ?? null,
      childName: childName.trim(),
      childAge: childAge ?? null,
      preferredLevel: preferredLevel ?? null,
      source: "form",
      status: "new",
      assignedTo: campaign.assignedTo ?? null,
      notes: notes ?? null,
    })
    .returning();

  res.status(201).json({ id: lead.id, message: "Submitted successfully" });
});

// ── PUBLIC get campaign info (for landing pages) ───────────────────────────────
router.get("/public/campaigns/:slug", async (req: Request, res: Response) => {
  const [c] = await db
    .select()
    .from(campaignsTable)
    .where(and(eq(campaignsTable.slug, (req.params.slug as string)), eq(campaignsTable.status, "active")));

  if (!c) return void res.status(404).json({ error: "Not found" });

  res.json({
    id: c.id,
    name: c.name,
    nameAr: c.nameAr,
    slug: c.slug,
    ctaType: c.ctaType,
    whatsappNumber: c.whatsappNumber,
    landingPageTitle: c.landingPageTitle,
    landingPageSubtitle: c.landingPageSubtitle,
    landingPageColor: c.landingPageColor,
    heroTitleEn: c.heroTitleEn,
    heroTitleAr: c.heroTitleAr,
    heroSubtitleEn: c.heroSubtitleEn,
    heroSubtitleAr: c.heroSubtitleAr,
    heroImage: c.heroImage,
    ctaTextEn: c.ctaTextEn,
    ctaTextAr: c.ctaTextAr,
    benefits: c.benefits,
    testimonials: c.testimonials,
    accentColor: c.accentColor,
    videoUrl: c.videoUrl,
  });
});

// ── ADD lead manually (authenticated) ─────────────────────────────────────────
router.post("/campaigns/:id/leads", requireAuth, requireMarketingRead, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  const campaignId = parsePositiveInt(req.params.id);
  if (!campaignId) return void res.status(400).json({ error: "Invalid id" });

  const campaign = await getAccessibleCampaign(user, campaignId);
  if (!campaign) return void res.status(404).json({ error: "Campaign not found" });

  const { parentName, parentPhone, parentEmail, childName, childAge, preferredLevel, source, notes, followUpDate, assignedTo } = req.body ?? {};
  if (!parentName || typeof parentName !== "string" || !parentPhone || typeof parentPhone !== "string" || !childName || typeof childName !== "string") {
    return void res.status(400).json({ error: "parentName, parentPhone, childName are required" });
  }

  let resolvedAssignedTo = campaign.assignedTo ?? null;
  if (assignedTo !== undefined && assignedTo !== null && assignedTo !== "") {
    const assigneeCheck = await resolveAssigneeForBranch(user, assignedTo, campaign.branchId ?? null);
    if (!assigneeCheck.ok) {
      return void res.status(assigneeCheck.status).json({ error: assigneeCheck.error });
    }
    resolvedAssignedTo = assigneeCheck.value;
  }

  const [lead] = await db
    .insert(leadsTable)
    .values({
      campaignId,
      parentName: parentName.trim(),
      parentPhone: parentPhone.trim(),
      parentEmail: parentEmail ?? null,
      childName: childName.trim(),
      childAge: childAge ?? null,
      preferredLevel: preferredLevel ?? null,
      source: source ?? "call",
      status: "new",
      assignedTo: resolvedAssignedTo,
      notes: notes ?? null,
      followUpDate: followUpDate ?? null,
    })
    .returning();

  res.status(201).json(lead);
});

// ── GET campaign ROI ───────────────────────────────────────────────────────────
router.get("/campaigns/:id/roi", requireAuth, requireMarketingFinance, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  const campaignId = parsePositiveInt(req.params.id);
  if (!campaignId) return void res.status(400).json({ error: "Invalid id" });

  const campaign = await getAccessibleCampaign(user, campaignId);
  if (!campaign) return void res.status(404).json({ error: "Campaign not found" });

  const [registeredLeads, expenses, levels] = await Promise.all([
    db
      .select({ id: leadsTable.id, childName: leadsTable.childName, preferredLevel: leadsTable.preferredLevel })
      .from(leadsTable)
      .where(and(eq(leadsTable.campaignId, campaignId), eq(leadsTable.status, "registered"))),
    db
      .select()
      .from(campaignExpensesTable)
      .where(eq(campaignExpensesTable.campaignId, campaignId))
      .orderBy(desc(campaignExpensesTable.createdAt)),
    db
      .select({ id: levelsTable.id, name: levelsTable.name, price: levelsTable.price })
      .from(levelsTable)
      .orderBy(levelsTable.name),
  ]);

  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);

  res.json({
    registeredLeads,
    expenses,
    levels,
    totalExpenses,
    registeredCount: registeredLeads.length,
  });
});

// ── ADD campaign expense ───────────────────────────────────────────────────────
router.post("/campaigns/:id/expenses", requireAuth, requireMarketingFinance, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  const campaignId = parsePositiveInt(req.params.id);
  if (!campaignId) return void res.status(400).json({ error: "Invalid id" });

  const campaign = await getAccessibleCampaign(user, campaignId);
  if (!campaign) return void res.status(404).json({ error: "Campaign not found" });

  const { description, amount, category } = req.body ?? {};
  if (!description || typeof description !== "string" || !description.trim() || amount === undefined || amount === null) {
    return void res.status(400).json({ error: "description and amount required" });
  }

  const parsedAmount = Number(amount);
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return void res.status(400).json({ error: "amount must be a positive number" });
  }

  const [expense] = await db
    .insert(campaignExpensesTable)
    .values({
      campaignId,
      description: description.trim(),
      amount: parsedAmount,
      category: category ?? "other",
    })
    .returning();

  res.status(201).json(expense);
});

// ── DELETE campaign expense ────────────────────────────────────────────────────
router.delete("/campaigns/expenses/:id", requireAuth, requireMarketingFinance, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  const id = parsePositiveInt(req.params.id);
  if (!id) return void res.status(400).json({ error: "Invalid id" });

  const [expense] = await db
    .select()
    .from(campaignExpensesTable)
    .where(eq(campaignExpensesTable.id, id));
  if (!expense) return void res.status(404).json({ error: "Expense not found" });

  const campaign = await getAccessibleCampaign(user, expense.campaignId);
  if (!campaign) return void res.status(404).json({ error: "Expense not found" });

  await db.delete(campaignExpensesTable).where(eq(campaignExpensesTable.id, id));
  res.json({ message: "Deleted" });
});

// ── UPDATE lead ────────────────────────────────────────────────────────────────
router.patch("/leads/:id", requireAuth, requireMarketingRead, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  const id = parsePositiveInt(req.params.id);
  if (!id) return void res.status(400).json({ error: "Invalid id" });

  const existingLead = await getAccessibleLead(user, id);
  if (!existingLead) return void res.status(404).json({ error: "Lead not found" });

  const { status, notes, followUpDate, assignedTo } = req.body ?? {};
  const updates: Record<string, unknown> = {
    updatedAt: new Date(),
  };
  if (status !== undefined) updates.status = status;
  if (notes !== undefined) updates.notes = notes || null;
  if (followUpDate !== undefined) updates.followUpDate = followUpDate || null;
  if (assignedTo !== undefined) {
    let leadBranchId = user.branchId ?? null;
    if (existingLead.campaignId != null) {
      const [camp] = await db
        .select({ branchId: campaignsTable.branchId })
        .from(campaignsTable)
        .where(eq(campaignsTable.id, existingLead.campaignId));
      leadBranchId = camp?.branchId ?? leadBranchId;
    }
    const assigneeCheck = await resolveAssigneeForBranch(user, assignedTo, leadBranchId);
    if (!assigneeCheck.ok) {
      return void res.status(assigneeCheck.status).json({ error: assigneeCheck.error });
    }
    updates.assignedTo = assigneeCheck.value;
  }

  const [updated] = await db
    .update(leadsTable)
    .set(updates)
    .where(eq(leadsTable.id, id))
    .returning();

  if (!updated) return void res.status(404).json({ error: "Lead not found" });
  res.json(updated);
});

// ── CONVERT lead to student ────────────────────────────────────────────────────
router.post("/leads/:id/convert-to-student", requireAuth, requireMarketingAdmin, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  if (!isPrimaryAdmin(user) && user.branchId == null) {
    return void res.status(403).json({ error: "Branch assignment required" });
  }

  const leadId = parsePositiveInt(req.params.id);
  if (!leadId) return void res.status(400).json({ error: "Invalid id" });

  const lead = await getAccessibleLead(user, leadId);
  if (!lead) return void res.status(404).json({ error: "Lead not found" });

  const {
    name, gender, dateOfBirth, levelId, branchId,
    guardianName, guardianPhone, guardianPhone2,
    notes, enrollmentDate,
  } = req.body ?? {};

  if (!name || typeof name !== "string" || !name.trim()) {
    return void res.status(400).json({ error: "Student name is required" });
  }

  let requestedBranchId: number | null = null;
  if (branchId !== undefined && branchId !== null && branchId !== "") {
    requestedBranchId = parsePositiveInt(branchId);
    if (!requestedBranchId) return void res.status(400).json({ error: "Invalid branchId" });
    if (!isPrimaryAdmin(user) && requestedBranchId !== user.branchId) {
      return void res.status(403).json({ error: "Cannot assign student to another branch" });
    }
  } else if (lead.campaignId != null) {
    const [camp] = await db
      .select({ branchId: campaignsTable.branchId })
      .from(campaignsTable)
      .where(eq(campaignsTable.id, lead.campaignId));
    requestedBranchId = camp?.branchId ?? null;
  }

  const resolvedBranchId = await resolveBranchIdForWrite(user, requestedBranchId);
  if (!isPrimaryAdmin(user) && resolvedBranchId == null) {
    return void res.status(403).json({ error: "Branch assignment required" });
  }
  if (resolvedBranchId != null && !(await validateBranchExists(resolvedBranchId))) {
    return void res.status(400).json({ error: "Branch not found" });
  }

  const parsedLevelId = parsePositiveInt(levelId);
  if (levelId !== undefined && levelId !== null && levelId !== "" && !parsedLevelId) {
    return void res.status(400).json({ error: "Invalid levelId" });
  }

  try {
    const [student] = await db
      .insert(studentsTable)
      .values({
        name: name.trim(),
        gender: gender ?? null,
        dateOfBirth: dateOfBirth ?? null,
        levelId: parsedLevelId,
        branchId: resolvedBranchId,
        guardianName: guardianName ?? lead.parentName,
        guardianPhone: guardianPhone ?? lead.parentPhone,
        guardianPhone2: guardianPhone2 ?? null,
        referralSource: `campaign_lead_${leadId}`,
        notes: notes ?? lead.notes ?? null,
        enrollmentDate: enrollmentDate ?? new Date().toISOString().split("T")[0],
        behavioralFlags: [],
      })
      .returning();

    let payment = null;
    if (parsedLevelId) {
      const [level] = await db
        .select({ id: levelsTable.id, price: levelsTable.price })
        .from(levelsTable)
        .where(eq(levelsTable.id, parsedLevelId));

      if (level) {
        const dueDate = new Date();
        dueDate.setDate(dueDate.getDate() + 30);
        const [newPayment] = await db
          .insert(paymentsTable)
          .values({
            studentId: student.id,
            levelId: level.id,
            amountDue: level.price ?? 0,
            amountPaid: 0,
            status: "pending",
            dueDate: dueDate.toISOString().split("T")[0],
          })
          .returning();
        payment = newPayment;
      }
    }

    await db
      .update(leadsTable)
      .set({ status: "registered", updatedAt: new Date() })
      .where(eq(leadsTable.id, leadId));

    return void res.json({ success: true, student, payment });
  } catch (err) {
    console.error("convert-to-student error:", err);
    return void res.status(500).json({ error: "Failed to convert lead to student" });
  }
});

// ── POST /leads/:id/request-enrollment ─────────────────────────────────────────
router.post("/leads/:id/request-enrollment", requireAuth, requireMarketingFinance, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  const leadId = parsePositiveInt(req.params.id);
  if (!leadId) return void res.status(400).json({ error: "Invalid id" });

  const lead = await getAccessibleLead(user, leadId);
  if (!lead) return void res.status(404).json({ error: "Lead not found" });

  const existing = await db
    .select()
    .from(marketingEnrollmentRequestsTable)
    .where(eq(marketingEnrollmentRequestsTable.leadId, leadId));

  if (existing.length > 0 && existing[0].status === "pending") {
    return void res.status(409).json({ error: "Enrollment request already exists" });
  }

  let derivedBranchId: number | null = isPrimaryAdmin(user) ? null : user.branchId ?? null;
  if (lead.campaignId != null) {
    const [camp] = await db
      .select({ branchId: campaignsTable.branchId })
      .from(campaignsTable)
      .where(eq(campaignsTable.id, lead.campaignId));
    derivedBranchId = camp?.branchId ?? derivedBranchId;
  }

  const [request] = await db
    .insert(marketingEnrollmentRequestsTable)
    .values({
      leadId,
      campaignId: lead.campaignId ?? null,
      branchId: derivedBranchId,
      childName: lead.childName,
      parentName: lead.parentName,
      parentPhone: lead.parentPhone,
      parentEmail: lead.parentEmail ?? null,
      childAge: lead.childAge ?? null,
      preferredLevel: lead.preferredLevel ?? null,
      notes: lead.notes ?? null,
      status: "pending",
    })
    .returning();

  await db.update(leadsTable).set({ status: "interested", updatedAt: new Date() }).where(eq(leadsTable.id, leadId));

  res.status(201).json(request);
});

// ── GET /marketing-enrollment-requests ─────────────────────────────────────────
router.get("/marketing-enrollment-requests", requireAuth, requireMarketingAdmin, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;

  if (!isPrimaryAdmin(user) && user.branchId == null) {
    return void res.json([]);
  }

  const requests = await db
    .select({
      id: marketingEnrollmentRequestsTable.id,
      leadId: marketingEnrollmentRequestsTable.leadId,
      campaignId: marketingEnrollmentRequestsTable.campaignId,
      childName: marketingEnrollmentRequestsTable.childName,
      parentName: marketingEnrollmentRequestsTable.parentName,
      parentPhone: marketingEnrollmentRequestsTable.parentPhone,
      parentEmail: marketingEnrollmentRequestsTable.parentEmail,
      childAge: marketingEnrollmentRequestsTable.childAge,
      preferredLevel: marketingEnrollmentRequestsTable.preferredLevel,
      notes: marketingEnrollmentRequestsTable.notes,
      status: marketingEnrollmentRequestsTable.status,
      adminNotes: marketingEnrollmentRequestsTable.adminNotes,
      levelId: marketingEnrollmentRequestsTable.levelId,
      branchId: marketingEnrollmentRequestsTable.branchId,
      createdAt: marketingEnrollmentRequestsTable.createdAt,
      campaignName: campaignsTable.name,
      campaignNameAr: campaignsTable.nameAr,
      campaignBranchId: campaignsTable.branchId,
    })
    .from(marketingEnrollmentRequestsTable)
    .leftJoin(campaignsTable, eq(marketingEnrollmentRequestsTable.campaignId, campaignsTable.id))
    .orderBy(desc(marketingEnrollmentRequestsTable.createdAt));

  const visible = isPrimaryAdmin(user)
    ? requests
    : requests.filter((r) => (r.branchId ?? r.campaignBranchId) === user.branchId);

  res.json(visible.map(({ campaignBranchId: _cb, ...rest }) => rest));
});

// ── POST /marketing-enrollment-requests/:id/approve ────────────────────────────
router.post("/marketing-enrollment-requests/:id/approve", requireAuth, requireMarketingAdmin, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  if (!isPrimaryAdmin(user) && user.branchId == null) {
    return void res.status(403).json({ error: "Branch assignment required" });
  }

  const id = parsePositiveInt(req.params.id);
  if (!id) return void res.status(400).json({ error: "Invalid id" });

  const [request] = await db
    .select({
      row: marketingEnrollmentRequestsTable,
      campaignBranchId: campaignsTable.branchId,
    })
    .from(marketingEnrollmentRequestsTable)
    .leftJoin(campaignsTable, eq(marketingEnrollmentRequestsTable.campaignId, campaignsTable.id))
    .where(eq(marketingEnrollmentRequestsTable.id, id));

  if (!request) return void res.status(404).json({ error: "Request not found" });

  const effectiveRequestBranchId = request.row.branchId ?? request.campaignBranchId ?? null;
  if (!isPrimaryAdmin(user) && effectiveRequestBranchId !== user.branchId) {
    return void res.status(404).json({ error: "Request not found" });
  }
  if (request.row.status !== "pending") return void res.status(400).json({ error: "Already processed" });

  const { name, gender, dateOfBirth, levelId, branchId, guardianPhone2, adminNotes, enrollmentDate, price, notes } = req.body ?? {};

  let requestedBranchId: number | null = effectiveRequestBranchId;
  if (branchId !== undefined && branchId !== null && branchId !== "") {
    const parsedBranch = parsePositiveInt(branchId);
    if (!parsedBranch) return void res.status(400).json({ error: "Invalid branchId" });
    if (!isPrimaryAdmin(user) && parsedBranch !== user.branchId) {
      return void res.status(403).json({ error: "Cannot enroll student into another branch" });
    }
    requestedBranchId = parsedBranch;
  }

  const resolvedBranchId = await resolveBranchIdForWrite(user, requestedBranchId);
  if (!isPrimaryAdmin(user) && resolvedBranchId == null) {
    return void res.status(403).json({ error: "Branch assignment required" });
  }
  if (resolvedBranchId != null && !(await validateBranchExists(resolvedBranchId))) {
    return void res.status(400).json({ error: "Branch not found" });
  }

  const finalLevelId = levelId !== undefined && levelId !== null && levelId !== ""
    ? parsePositiveInt(levelId)
    : request.row.levelId;
  if (levelId !== undefined && levelId !== null && levelId !== "" && !finalLevelId) {
    return void res.status(400).json({ error: "Invalid levelId" });
  }

  const [student] = await db.insert(studentsTable).values({
    name: ((typeof name === "string" && name.trim()) ? name : request.row.childName).trim(),
    gender: gender ?? null,
    dateOfBirth: dateOfBirth ?? null,
    levelId: finalLevelId ?? null,
    branchId: resolvedBranchId,
    guardianName: request.row.parentName,
    guardianPhone: request.row.parentPhone,
    guardianPhone2: guardianPhone2 ?? null,
    referralSource: `marketing_lead_${request.row.leadId}`,
    notes: notes ?? request.row.notes ?? null,
    enrollmentDate: enrollmentDate ?? new Date().toISOString().split("T")[0],
    behavioralFlags: [],
  }).returning();

  let payment = null;
  if (finalLevelId) {
    const [level] = await db.select({ id: levelsTable.id, price: levelsTable.price })
      .from(levelsTable).where(eq(levelsTable.id, finalLevelId));
    if (level) {
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 30);
      const customPrice = price !== undefined && price !== null && price !== "" ? Number(price) : null;
      const [newPayment] = await db.insert(paymentsTable).values({
        studentId: student.id,
        levelId: level.id,
        amountDue: customPrice !== null && Number.isFinite(customPrice) ? customPrice : (level.price ?? 0),
        amountPaid: 0,
        status: "pending",
        dueDate: dueDate.toISOString().split("T")[0],
      }).returning();
      payment = newPayment;
    }
  }

  await db.update(marketingEnrollmentRequestsTable)
    .set({ status: "approved", adminNotes: adminNotes ?? null, branchId: resolvedBranchId, updatedAt: new Date() })
    .where(eq(marketingEnrollmentRequestsTable.id, id));

  await db.update(leadsTable).set({ status: "registered", updatedAt: new Date() }).where(eq(leadsTable.id, request.row.leadId));

  res.json({ success: true, student, payment });
});

// ── POST /marketing-enrollment-requests/:id/reject ─────────────────────────────
router.post("/marketing-enrollment-requests/:id/reject", requireAuth, requireMarketingAdmin, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  const id = parsePositiveInt(req.params.id);
  if (!id) return void res.status(400).json({ error: "Invalid id" });

  const [request] = await db
    .select({
      row: marketingEnrollmentRequestsTable,
      campaignBranchId: campaignsTable.branchId,
    })
    .from(marketingEnrollmentRequestsTable)
    .leftJoin(campaignsTable, eq(marketingEnrollmentRequestsTable.campaignId, campaignsTable.id))
    .where(eq(marketingEnrollmentRequestsTable.id, id));

  if (!request) return void res.status(404).json({ error: "Request not found" });

  const effectiveRequestBranchId = request.row.branchId ?? request.campaignBranchId ?? null;
  if (!isPrimaryAdmin(user) && (user.branchId == null || effectiveRequestBranchId !== user.branchId)) {
    return void res.status(404).json({ error: "Request not found" });
  }

  const { adminNotes } = req.body ?? {};

  await db.update(marketingEnrollmentRequestsTable)
    .set({ status: "rejected", adminNotes: adminNotes ?? null, updatedAt: new Date() })
    .where(eq(marketingEnrollmentRequestsTable.id, id));

  res.json({ message: "Rejected" });
});

// ── DELETE lead ────────────────────────────────────────────────────────────────
router.delete("/leads/:id", requireAuth, requireMarketingAdmin, async (req: Request, res: Response) => {
  const user = (req as Request & { user: AuthUser }).user;
  const id = parsePositiveInt(req.params.id);
  if (!id) return void res.status(400).json({ error: "Invalid id" });

  const lead = await getAccessibleLead(user, id);
  if (!lead) return void res.status(404).json({ error: "Lead not found" });

  await db.delete(leadsTable).where(eq(leadsTable.id, id));
  res.json({ message: "Deleted" });
});

export default router;
