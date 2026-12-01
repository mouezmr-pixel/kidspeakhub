import { Router, type IRouter, type Request, type Response } from "express";
import { eq, desc } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db, registrationRequestsTable, usersTable, branchesTable } from "@workspace/db";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { isPrimaryAdmin, resolveBranchIdForWrite } from "../lib/ownership";
import { notifyRole } from "./notifications";
import { createRateLimitMiddleware, createPhoneRateLimitMiddleware } from "../lib/rateLimit";

const router: IRouter = Router();

const requireRegistrationAccess = requireAccess({
  roles: ["admin", "receptionist"],
  permission: "registration_requests",
});

const registrationRateLimiter = createRateLimitMiddleware({
  windowMs: 15 * 60_000,
  max: 30,
  keyPrefix: "public-registration",
  message: "Too many registration requests. Please try again later.",
});
const registrationPhoneRateLimiter = createPhoneRateLimitMiddleware({
  windowMs: 60 * 60_000,
  max: 3,
  keyPrefix: "public-registration-phone",
  message: "Too many registration requests for this phone number. Please try again later.",
});

/* ── Public: Submit a parent registration request ─────────────────────────── */
router.post("/public/registration-requests", registrationRateLimiter, registrationPhoneRateLimiter, async (req: Request, res: Response): Promise<void> => {
  const { fullName, email, phone, whatsappPhone, address, source } = req.body ?? {};

  if (!fullName || typeof fullName !== "string" || fullName.trim().length < 2) {
    res.status(400).json({ error: "Full name is required." });
    return;
  }
  if (!email || typeof email !== "string" || !email.includes("@")) {
    res.status(400).json({ error: "A valid email address is required." });
    return;
  }
  if (!phone || typeof phone !== "string" || phone.trim().length < 8) {
    res.status(400).json({ error: "A valid phone number is required." });
    return;
  }

  const [existing] = await db
    .select({ id: registrationRequestsTable.id })
    .from(registrationRequestsTable)
    .where(eq(registrationRequestsTable.email, email.trim().toLowerCase()));

  if (existing) {
    res.status(409).json({ error: "A request with this email already exists." });
    return;
  }

  const [request] = await db
    .insert(registrationRequestsTable)
    .values({
      fullName: fullName.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      whatsappPhone: whatsappPhone?.trim() || null,
      address: address?.trim() || null,
      source: (typeof source === "string" && source.trim()) ? source.trim() : null,
      status: "pending",
    })
    .returning();

  // Notify admins and receptionists of new registration
  await notifyRole("admin", "new_registration", `طلب تسجيل جديد — ${fullName.trim()}`, `هاتف: ${phone.trim()}`, "/admin/registration-requests");
  await notifyRole("receptionist", "new_registration", `طلب تسجيل جديد — ${fullName.trim()}`, `هاتف: ${phone.trim()}`, "/admin/registration-requests");

  res.status(201).json(request);
});

/* ── Admin: List all registration requests ────────────────────────────────── */
// Note: registration_requests table has no branchId column, so non-primary-admin
// staff without a branchId still fail closed ([]).
router.get(
  "/admin/registration-requests",
  requireAuth,
  requireRegistrationAccess,
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    if (!isPrimaryAdmin(user) && user.branchId == null) {
      res.json([]);
      return;
    }

    const requests = await db
      .select()
      .from(registrationRequestsTable)
      .orderBy(desc(registrationRequestsTable.createdAt));
    res.json(requests);
  },
);

/* ── Admin: Approve request & create parent account ──────────────────────── */
router.post(
  "/admin/registration-requests/:id/approve",
  requireAuth,
  requireRegistrationAccess,
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    if (!isPrimaryAdmin(user) && user.branchId == null) {
      res.status(403).json({ error: "Branch assignment required" });
      return;
    }

    const id = Number.parseInt((req.params.id as string), 10);
    if (!Number.isInteger(id) || id <= 0) { res.status(400).json({ error: "Invalid ID" }); return; }

    const { loginEmail, password, displayName, branchId } = req.body ?? {};

    if (!loginEmail || typeof loginEmail !== "string" || !loginEmail.includes("@")) {
      res.status(400).json({ error: "A valid login email is required." });
      return;
    }
    if (!password || typeof password !== "string" || password.length < 8) {
      res.status(400).json({ error: "Password must be at least 8 characters." });
      return;
    }

    let requestedBranchId: number | null = null;
    if (branchId !== undefined && branchId !== null && branchId !== "") {
      const parsedBranchId = Number.parseInt(String(branchId), 10);
      if (!Number.isInteger(parsedBranchId) || parsedBranchId <= 0) {
        res.status(400).json({ error: "Invalid branchId" });
        return;
      }
      if (!isPrimaryAdmin(user) && parsedBranchId !== user.branchId) {
        res.status(403).json({ error: "Cannot assign parent to another branch" });
        return;
      }
      requestedBranchId = parsedBranchId;
    }

    const resolvedBranchId = await resolveBranchIdForWrite(user, requestedBranchId);
    if (!isPrimaryAdmin(user) && resolvedBranchId == null) {
      res.status(403).json({ error: "Branch assignment required" });
      return;
    }
    if (resolvedBranchId != null) {
      const [branch] = await db
        .select({ id: branchesTable.id })
        .from(branchesTable)
        .where(eq(branchesTable.id, resolvedBranchId));
      if (!branch) {
        res.status(400).json({ error: "Branch not found" });
        return;
      }
    }

    const [request] = await db
      .select()
      .from(registrationRequestsTable)
      .where(eq(registrationRequestsTable.id, id));

    if (!request) { res.status(404).json({ error: "Request not found" }); return; }
    if (request.status !== "pending") {
      res.status(400).json({ error: "This request has already been processed." });
      return;
    }

    const [existingUser] = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(eq(usersTable.email, loginEmail.trim().toLowerCase()));

    if (existingUser) {
      res.status(409).json({ error: "A user with this email already exists." });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const [newUser] = await db
      .insert(usersTable)
      .values({
        name: (displayName?.trim() || request.fullName),
        email: loginEmail.trim().toLowerCase(),
        passwordHash,
        role: "parent",
        branchId: resolvedBranchId,
        phone: request.phone,
        phone2: request.whatsappPhone ?? undefined,
        status: "active",
      })
      .returning();

    await db
      .update(registrationRequestsTable)
      .set({ status: "approved" })
      .where(eq(registrationRequestsTable.id, id));

    const { passwordHash: _, ...safeUser } = newUser;
    res.json({ user: safeUser, message: "Parent account created successfully." });
  },
);

/* ── Admin: Reject / delete a request ────────────────────────────────────── */
router.delete(
  "/admin/registration-requests/:id",
  requireAuth,
  requireRegistrationAccess,
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    if (!isPrimaryAdmin(user) && user.branchId == null) {
      res.status(403).json({ error: "Branch assignment required" });
      return;
    }

    const id = Number.parseInt((req.params.id as string), 10);
    if (!Number.isInteger(id) || id <= 0) { res.status(400).json({ error: "Invalid ID" }); return; }

    const [existing] = await db
      .select({ id: registrationRequestsTable.id })
      .from(registrationRequestsTable)
      .where(eq(registrationRequestsTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "Request not found" });
      return;
    }

    await db
      .update(registrationRequestsTable)
      .set({ status: "rejected" })
      .where(eq(registrationRequestsTable.id, id));

    res.json({ message: "Request rejected." });
  },
);

export default router;
