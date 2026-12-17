import { Router, type Request, type Response } from "express";
import { eq, and, gte, lte, desc, inArray } from "drizzle-orm";
import {
  db,
  eventsTable,
  eventInvitationsTable,
  usersTable,
  groupsTable,
  groupStudentsTable,
  classSessionsTable,
  adhocSessionsTable,
  consultationsTable,
  studentsTable,
} from "@workspace/db";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { isPrimaryAdmin } from "../lib/ownership";

const router = Router();

const VALID_EVENT_TYPES = ["meeting", "workshop", "school_event", "other"] as const;

const requireScheduleRead = requireAccess({
  permission: ["schedule", "my_profile"],
});

const requireEventsAdmin = requireAccess({
  roles: ["admin"],
  permission: "schedule",
});

async function getAccessibleEvent(user: AuthUser, eventId: number) {
  const [ev] = await db.select().from(eventsTable).where(eq(eventsTable.id, eventId));
  if (!ev) return null;
  if (isPrimaryAdmin(user)) return ev;
  if (user.branchId == null) return null;
  if (ev.createdBy === user.id) return ev;

  const [creator] = await db
    .select({ branchId: usersTable.branchId })
    .from(usersTable)
    .where(eq(usersTable.id, ev.createdBy));
  if (!creator || creator.branchId !== user.branchId) return null;
  return ev;
}

// ── GET /schedule/my — role- and branch-based calendar items ──────────────────
router.get("/schedule/my", requireAuth, requireScheduleRead, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const items: any[] = [];
  const primaryAdmin = isPrimaryAdmin(user);
  const staffHasBranch = primaryAdmin || (user.role !== "parent" && user.branchId != null);

  // Date range: 4 weeks back + 12 weeks ahead
  const now = new Date();
  const start = new Date(now);
  start.setDate(start.getDate() - 28);
  const end = new Date(now);
  end.setDate(end.getDate() + 84);
  const startStr = start.toISOString().split("T")[0];
  const endStr = end.toISOString().split("T")[0];

  // ── CLASS SESSIONS ──────────────────────────────────────────────────────────
  if (staffHasBranch && ["admin", "teacher", "psychologist", "branch_manager"].includes(user.role)) {
    const baseConditions = [
      gte(classSessionsTable.sessionDate, startStr),
      lte(classSessionsTable.sessionDate, endStr),
    ];
    if (!primaryAdmin) {
      baseConditions.push(eq(groupsTable.branchId, user.branchId!));
    }
    if (user.role === "teacher") {
      baseConditions.push(eq(classSessionsTable.teacherId, user.id));
    } else if (user.role === "psychologist") {
      baseConditions.push(eq(classSessionsTable.psychologistId, user.id));
    }

    const sessions = await db
      .select({
        id: classSessionsTable.id,
        groupId: classSessionsTable.groupId,
        date: classSessionsTable.sessionDate,
        time: classSessionsTable.sessionTime,
        title: classSessionsTable.lessonTitle,
        notes: classSessionsTable.notes,
        status: classSessionsTable.status,
        sessionType: classSessionsTable.sessionType,
        groupName: groupsTable.name,
      })
      .from(classSessionsTable)
      .innerJoin(groupsTable, eq(classSessionsTable.groupId, groupsTable.id))
      .where(and(...baseConditions));

    for (const s of sessions) {
      items.push({
        id: `cs-${s.id}`,
        type: "session",
        color: "blue",
        title: s.title || s.groupName || "Class Session",
        subtitle: s.groupName ?? undefined,
        date: s.date,
        startTime: s.time ?? undefined,
        notes: s.notes ?? undefined,
        status: s.status ?? undefined,
        sessionType: s.sessionType ?? undefined,
        sourceId: s.id,
        sourceTable: "class_sessions",
      });
    }
  }

  // ── PARENT: children's group sessions ──────────────────────────────────────
  if (user.role === "parent") {
    const rows = await db
      .select({
        id: classSessionsTable.id,
        date: classSessionsTable.sessionDate,
        time: classSessionsTable.sessionTime,
        title: classSessionsTable.lessonTitle,
        groupName: groupsTable.name,
        status: classSessionsTable.status,
        childName: studentsTable.name,
        childId: studentsTable.id,
      })
      .from(studentsTable)
      .innerJoin(groupStudentsTable, eq(groupStudentsTable.studentId, studentsTable.id))
      .innerJoin(
        classSessionsTable,
        and(
          eq(classSessionsTable.groupId, groupStudentsTable.groupId),
          gte(classSessionsTable.sessionDate, startStr),
          lte(classSessionsTable.sessionDate, endStr),
        ),
      )
      .leftJoin(groupsTable, eq(classSessionsTable.groupId, groupsTable.id))
      .where(eq(studentsTable.parentId, user.id));

    for (const s of rows) {
      items.push({
        id: `cs-${s.id}-${s.childId}`,
        type: "session",
        color: "blue",
        title: s.groupName || "Class Session",
        subtitle: s.childName ?? undefined,
        date: s.date,
        startTime: s.time ?? undefined,
        status: s.status ?? undefined,
        childName: s.childName ?? undefined,
        sourceId: s.id,
        sourceTable: "class_sessions",
      });
    }
  }

  // ── PSYCHOLOGIST / ADMIN: adhoc sessions ───────────────────────────────────
  if (staffHasBranch && ["admin", "psychologist"].includes(user.role)) {
    const adhocConditions = [
      gte(adhocSessionsTable.sessionDate, startStr),
      lte(adhocSessionsTable.sessionDate, endStr),
    ];
    if (!primaryAdmin) {
      adhocConditions.push(eq(studentsTable.branchId, user.branchId!));
    }
    if (user.role === "psychologist") {
      adhocConditions.push(eq(adhocSessionsTable.psychologistId, user.id));
    }

    const adhocs = await db
      .select({
        id: adhocSessionsTable.id,
        date: adhocSessionsTable.sessionDate,
        durationMinutes: adhocSessionsTable.durationMinutes,
        title: adhocSessionsTable.title,
        notes: adhocSessionsTable.notes,
        studentName: studentsTable.name,
      })
      .from(adhocSessionsTable)
      .innerJoin(studentsTable, eq(adhocSessionsTable.studentId, studentsTable.id))
      .where(and(...adhocConditions));

    for (const a of adhocs) {
      items.push({
        id: `adhoc-${a.id}`,
        type: "session",
        color: "blue",
        title: a.title || "Support Session",
        subtitle: a.studentName ?? undefined,
        date: a.date,
        durationMinutes: a.durationMinutes ?? undefined,
        notes: a.notes ?? undefined,
        sourceId: a.id,
        sourceTable: "adhoc_sessions",
      });
    }
  }

  // ── CONSULTATIONS (scheduled) ───────────────────────────────────────────────
  if (user.role === "parent" || (staffHasBranch && ["admin", "branch_manager", "psychologist"].includes(user.role))) {
    const consultFilter =
      user.role === "admin" || user.role === "branch_manager"
        ? eq(consultationsTable.status, "approved")
        : user.role === "psychologist"
          ? and(eq(consultationsTable.psychologistId, user.id), eq(consultationsTable.status, "approved"))
          : and(eq(consultationsTable.parentId, user.id), eq(consultationsTable.status, "approved"));

    const rawConsultations = await db
      .select({
        id: consultationsTable.id,
        parentId: consultationsTable.parentId,
        studentId: consultationsTable.studentId,
        scheduledDate: consultationsTable.scheduledDate,
        type: consultationsTable.type,
        status: consultationsTable.status,
        parentNotes: consultationsTable.parentNotes,
        adminDescription: consultationsTable.adminDescription,
        parentName: usersTable.name,
        parentBranchId: usersTable.branchId,
        studentName: studentsTable.name,
        studentBranchId: studentsTable.branchId,
      })
      .from(consultationsTable)
      .leftJoin(usersTable, eq(consultationsTable.parentId, usersTable.id))
      .leftJoin(studentsTable, eq(consultationsTable.studentId, studentsTable.id))
      .where(consultFilter);

    let branchParentIds: Set<number> | null = null;
    if (!primaryAdmin && user.role !== "parent") {
      const branchStudents = await db
        .select({ parentId: studentsTable.parentId })
        .from(studentsTable)
        .where(eq(studentsTable.branchId, user.branchId!));
      branchParentIds = new Set(branchStudents.map((s) => s.parentId).filter((pid): pid is number => pid != null));
    }

    for (const c of rawConsultations) {
      if (!c.scheduledDate) continue;
      if (c.scheduledDate < startStr || c.scheduledDate > endStr) continue;
      if (!primaryAdmin && user.role !== "parent") {
        if (c.studentId != null) {
          if (c.studentBranchId !== user.branchId) continue;
        } else if (c.parentBranchId !== user.branchId && !branchParentIds?.has(c.parentId)) {
          continue;
        }
      }
      items.push({
        id: `consult-${c.id}`,
        type: "consultation",
        color: "teal",
        title: "Consultation",
        subtitle: c.parentName ?? c.studentName ?? undefined,
        date: c.scheduledDate,
        notes: c.adminDescription || c.parentNotes || undefined,
        consultType: c.type,
        sourceId: c.id,
        sourceTable: "consultations",
      });
    }
  }

  // ── SCHOOL EVENTS (only primary admin or invited users) ─────────────────────
  let eventItems: Array<typeof eventsTable.$inferSelect> = [];
  if (primaryAdmin) {
    eventItems = await db
      .select()
      .from(eventsTable)
      .where(and(gte(eventsTable.date, startStr), lte(eventsTable.date, endStr)))
      .orderBy(eventsTable.date);
  } else {
    const invites = await db
      .select({ eventId: eventInvitationsTable.eventId })
      .from(eventInvitationsTable)
      .where(eq(eventInvitationsTable.userId, user.id));

    const invitedIds = invites.map((i) => i.eventId);
    if (invitedIds.length > 0) {
      eventItems = await db
        .select()
        .from(eventsTable)
        .where(
          and(
            inArray(eventsTable.id, invitedIds),
            gte(eventsTable.date, startStr),
            lte(eventsTable.date, endStr),
          ),
        );
    }
  }

  const colorMap: Record<string, string> = {
    meeting: "orange",
    workshop: "green",
    school_event: "purple",
    other: "gray",
  };

  for (const ev of eventItems) {
    items.push({
      id: `ev-${ev.id}`,
      type: ev.type,
      color: colorMap[ev.type] ?? "gray",
      title: ev.title,
      subtitle: ev.location ?? undefined,
      date: ev.date,
      startTime: ev.startTime ?? undefined,
      endTime: ev.endTime ?? undefined,
      description: ev.description ?? undefined,
      location: ev.location ?? undefined,
      isPaid: ev.isPaid,
      price: ev.price ?? undefined,
      sourceId: ev.id,
      sourceTable: "events",
    });
  }

  items.sort((a, b) => {
    const d = a.date.localeCompare(b.date);
    if (d !== 0) return d;
    return (a.startTime ?? "").localeCompare(b.startTime ?? "");
  });

  res.json(items);
});

// ── GET /events — list events (admin branch-scoped with invitees; non-admin only invited events without invitee lists) ────
router.get("/events", requireAuth, requireScheduleRead, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;

  if (user.role === "admin") {
    if (!isPrimaryAdmin(user) && user.branchId == null) {
      res.json([]);
      return;
    }

    const events = isPrimaryAdmin(user)
      ? await db.select().from(eventsTable).orderBy(desc(eventsTable.date))
      : await db
          .select({ event: eventsTable })
          .from(eventsTable)
          .leftJoin(usersTable, eq(eventsTable.createdBy, usersTable.id))
          .where(eq(usersTable.branchId, user.branchId!))
          .orderBy(desc(eventsTable.date))
          .then((rows) => rows.map((r) => r.event));

    const enriched = await Promise.all(
      events.map(async (ev) => {
        const invites = await db
          .select({ userId: eventInvitationsTable.userId, userName: usersTable.name })
          .from(eventInvitationsTable)
          .leftJoin(usersTable, eq(eventInvitationsTable.userId, usersTable.id))
          .where(eq(eventInvitationsTable.eventId, ev.id));
        return { ...ev, invitees: invites };
      }),
    );

    res.json(enriched);
    return;
  }

  const invites = await db
    .select({ eventId: eventInvitationsTable.eventId })
    .from(eventInvitationsTable)
    .where(eq(eventInvitationsTable.userId, user.id));

  const invitedIds = invites.map((i) => i.eventId);
  if (invitedIds.length === 0) {
    res.json([]);
    return;
  }

  const invitedEvents = await db
    .select()
    .from(eventsTable)
    .where(inArray(eventsTable.id, invitedIds))
    .orderBy(desc(eventsTable.date));

  res.json(invitedEvents);
});

// ── POST /events — create event (admin) ───────────────────────────────────────
router.post("/events", requireAuth, requireEventsAdmin, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  if (!isPrimaryAdmin(user) && user.branchId == null) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const { type, title, description, date, startTime, endTime, location, isPaid, price, inviteeIds } = (req.body ?? {}) as any;
  if (typeof title !== "string" || !title.trim() || typeof date !== "string" || !date.trim()) {
    res.status(400).json({ error: "title and date are required" });
    return;
  }

  const resolvedType = type ?? "other";
  if (!VALID_EVENT_TYPES.includes(resolvedType)) {
    res.status(400).json({ error: "Invalid event type" });
    return;
  }

  const parsedPrice = isPaid && price !== undefined && price !== null && String(price).trim() !== ""
    ? Number.parseFloat(String(price))
    : null;
  if (parsedPrice !== null && (!Number.isFinite(parsedPrice) || parsedPrice < 0)) {
    res.status(400).json({ error: "Invalid price" });
    return;
  }

  let validatedInviteeIds: number[] = [];
  if (inviteeIds !== undefined) {
    if (!Array.isArray(inviteeIds)) {
      res.status(400).json({ error: "inviteeIds must be an array" });
      return;
    }
    validatedInviteeIds = [...new Set(inviteeIds.map((x: unknown) => Number.parseInt(String(x), 10)))];
    if (validatedInviteeIds.some((id) => !Number.isInteger(id) || id <= 0)) {
      res.status(400).json({ error: "Invalid inviteeIds" });
      return;
    }
    if (validatedInviteeIds.length > 0) {
      const targetUsers = await db
        .select({ id: usersTable.id, branchId: usersTable.branchId })
        .from(usersTable)
        .where(inArray(usersTable.id, validatedInviteeIds));
      if (targetUsers.length !== validatedInviteeIds.length) {
        res.status(400).json({ error: "One or more invited users do not exist" });
        return;
      }
      if (!isPrimaryAdmin(user) && targetUsers.some((u) => u.branchId !== user.branchId)) {
        res.status(404).json({ error: "One or more invited users not found" });
        return;
      }
    }
  }

  const [ev] = await db.insert(eventsTable).values({
    type: resolvedType,
    title: title.trim(),
    description: typeof description === "string" && description.trim() ? description.trim() : null,
    date: date.trim(),
    startTime: typeof startTime === "string" && startTime.trim() ? startTime.trim() : null,
    endTime: typeof endTime === "string" && endTime.trim() ? endTime.trim() : null,
    location: typeof location === "string" && location.trim() ? location.trim() : null,
    isPaid: Boolean(isPaid),
    price: parsedPrice,
    createdBy: user.id,
  }).returning();

  if (validatedInviteeIds.length > 0) {
    await db.insert(eventInvitationsTable).values(
      validatedInviteeIds.map((uid) => ({ eventId: ev.id, userId: uid })),
    );
  }

  res.status(201).json(ev);
});

// ── PUT /events/:id — update event (admin) ────────────────────────────────────
router.put("/events/:id", requireAuth, requireEventsAdmin, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const id = Number.parseInt(req.params.id as string, 10);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const existing = await getAccessibleEvent(user, id);
  if (!existing) {
    res.status(404).json({ error: "Event not found" });
    return;
  }

  const { type, title, description, date, startTime, endTime, location, isPaid, price } = (req.body ?? {}) as any;
  if (type !== undefined && !VALID_EVENT_TYPES.includes(type)) {
    res.status(400).json({ error: "Invalid event type" });
    return;
  }

  const updates: Record<string, unknown> = {};
  if (type !== undefined) updates.type = type;
  if (title !== undefined) updates.title = String(title).trim();
  if (description !== undefined) updates.description = description ? String(description).trim() : null;
  if (date !== undefined) updates.date = String(date).trim();
  if (startTime !== undefined) updates.startTime = startTime ? String(startTime).trim() : null;
  if (endTime !== undefined) updates.endTime = endTime ? String(endTime).trim() : null;
  if (location !== undefined) updates.location = location ? String(location).trim() : null;
  if (isPaid !== undefined) updates.isPaid = Boolean(isPaid);
  if (price !== undefined) {
    const nextIsPaid = isPaid !== undefined ? Boolean(isPaid) : existing.isPaid;
    if (nextIsPaid && price !== null && price !== "") {
      const p = Number.parseFloat(String(price));
      if (!Number.isFinite(p) || p < 0) {
        res.status(400).json({ error: "Event price cannot be negative or invalid" });
        return;
      }
      updates.price = p;
    } else {
      updates.price = null;
    }
  }

  const [ev] = await db.update(eventsTable).set(updates).where(eq(eventsTable.id, id)).returning();
  if (!ev) {
    res.status(404).json({ error: "Event not found" });
    return;
  }
  res.json(ev);
});

// ── DELETE /events/:id — delete event (admin) ─────────────────────────────────
router.delete("/events/:id", requireAuth, requireEventsAdmin, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const id = Number.parseInt(req.params.id as string, 10);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const existing = await getAccessibleEvent(user, id);
  if (!existing) {
    res.status(404).json({ error: "Event not found" });
    return;
  }

  await db.delete(eventsTable).where(eq(eventsTable.id, id));
  res.json({ success: true });
});

// ── POST /events/:id/invitations — invite users (admin) ───────────────────────
router.post("/events/:id/invitations", requireAuth, requireEventsAdmin, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const id = Number.parseInt(req.params.id as string, 10);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const existingEvent = await getAccessibleEvent(user, id);
  if (!existingEvent) {
    res.status(404).json({ error: "Event not found" });
    return;
  }

  const { userIds } = (req.body ?? {}) as { userIds?: unknown };
  if (!Array.isArray(userIds) || userIds.length === 0) {
    res.status(400).json({ error: "userIds array required" });
    return;
  }

  const parsedUserIds = [...new Set(userIds.map((x) => Number.parseInt(String(x), 10)))];
  if (parsedUserIds.some((uid) => !Number.isInteger(uid) || uid <= 0)) {
    res.status(400).json({ error: "Invalid userIds" });
    return;
  }

  const targetUsers = await db
    .select({ id: usersTable.id, branchId: usersTable.branchId })
    .from(usersTable)
    .where(inArray(usersTable.id, parsedUserIds));
  if (targetUsers.length !== parsedUserIds.length) {
    res.status(400).json({ error: "One or more users do not exist" });
    return;
  }
  if (!isPrimaryAdmin(user) && targetUsers.some((u) => u.branchId !== user.branchId)) {
    res.status(404).json({ error: "One or more users not found" });
    return;
  }

  for (const uid of parsedUserIds) {
    const existing = await db
      .select()
      .from(eventInvitationsTable)
      .where(and(eq(eventInvitationsTable.eventId, id), eq(eventInvitationsTable.userId, uid)));
    if (existing.length === 0) {
      await db.insert(eventInvitationsTable).values({ eventId: id, userId: uid });
    }
  }

  res.status(201).json({ success: true });
});

// ── DELETE /events/:id/invitations/:userId — remove invite (admin) ────────────
router.delete("/events/:id/invitations/:userId", requireAuth, requireEventsAdmin, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const id = Number.parseInt(req.params.id as string, 10);
  const userId = Number.parseInt(req.params.userId as string, 10);
  if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(userId) || userId <= 0) {
    res.status(400).json({ error: "Invalid ids" });
    return;
  }

  const existingEvent = await getAccessibleEvent(user, id);
  if (!existingEvent) {
    res.status(404).json({ error: "Event not found" });
    return;
  }

  const deleted = await db
    .delete(eventInvitationsTable)
    .where(and(eq(eventInvitationsTable.eventId, id), eq(eventInvitationsTable.userId, userId)))
    .returning({ id: eventInvitationsTable.id });

  if (deleted.length === 0) {
    res.status(404).json({ error: "Invitation not found" });
    return;
  }

  res.json({ success: true });
});

export default router;
