import { Router, type IRouter, type Request, type Response } from "express";
import { and, eq, sql } from "drizzle-orm";
import { db, programsTable, levelsTable, usersTable, groupsTable } from "@workspace/db";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { isPrimaryAdmin } from "../lib/ownership";

const router: IRouter = Router();

const requireProgramsRead = requireAccess({
  permission: ["programs", "levels", "students", "groups", "evaluations"],
});

const requireProgramsManage = requireAccess({
  roles: ["admin"],
  permission: "programs",
});

async function enrichProgram(program: typeof programsTable.$inferSelect, user: AuthUser) {
  const levels = await db
    .select()
    .from(levelsTable)
    .where(eq(levelsTable.programId, program.id))
    .orderBy(levelsTable.name);

  let leadSpecialist: { id: number; name: string; role: string } | null = null;
  if (program.leadSpecialistId) {
    const [u] = await db
      .select({ id: usersTable.id, name: usersTable.name, role: usersTable.role })
      .from(usersTable)
      .where(eq(usersTable.id, program.leadSpecialistId));
    leadSpecialist = u ?? null;
  }

  const isPsych = program.type === "psychological";

  const levelsEnriched = await Promise.all(levels.map(async (l) => {
    let linkedGroups: { id: number; name: string; teacherName: string | null }[] = [];
    if (isPsych) {
      let groups: Array<{ id: number; name: string; teacherId: number | null }> = [];
      if (isPrimaryAdmin(user)) {
        groups = await db
          .select({ id: groupsTable.id, name: groupsTable.name, teacherId: groupsTable.teacherId })
          .from(groupsTable)
          .where(eq((groupsTable as any).psychologicalLevelId, l.id));
      } else if (user.branchId != null) {
        groups = await db
          .select({ id: groupsTable.id, name: groupsTable.name, teacherId: groupsTable.teacherId })
          .from(groupsTable)
          .where(and(eq((groupsTable as any).psychologicalLevelId, l.id), eq(groupsTable.branchId, user.branchId)));
      }
      linkedGroups = await Promise.all(groups.map(async (g) => {
        const teacher = g.teacherId
          ? await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, g.teacherId)).then(r => r[0])
          : null;
        return { id: g.id, name: g.name, teacherName: teacher?.name ?? null };
      }));
    }
    return { ...l, price: parseFloat(String(l.price)), createdAt: l.createdAt.toISOString(), linkedGroups };
  }));

  return {
    ...program,
    createdAt: program.createdAt.toISOString(),
    leadSpecialist,
    levels: levelsEnriched,
    levelCount: levels.length,
  };
}

/* ── GET /programs ── */
router.get("/programs", requireAuth, requireProgramsRead, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const programs = await db.select().from(programsTable).orderBy(programsTable.name);
  const enriched = await Promise.all(programs.map((p) => enrichProgram(p, user)));
  res.json(enriched);
});

/* ── GET /programs/:id ── */
router.get("/programs/:id", requireAuth, requireProgramsRead, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const id = Number.parseInt(req.params.id as string, 10);
  if (!Number.isInteger(id) || id <= 0) { res.status(400).json({ error: "Invalid program ID" }); return; }
  const [program] = await db.select().from(programsTable).where(eq(programsTable.id, id));
  if (!program) { res.status(404).json({ error: "Program not found" }); return; }
  res.json(await enrichProgram(program, user));
});

/* ── POST /programs ── */
router.post("/programs", requireAuth, requireProgramsManage, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  if (!isPrimaryAdmin(user) && user.branchId == null) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const { name, nameAr, type, description, descriptionAr, leadSpecialistId } = (req.body ?? {}) as any;
  if (typeof name !== "string" || !name.trim()) { res.status(400).json({ error: "Name is required" }); return; }
  if (!type || !["language", "psychological"].includes(type)) {
    res.status(400).json({ error: "Type must be 'language' or 'psychological'" }); return;
  }

  let parsedLeadId: number | null = null;
  if (leadSpecialistId !== undefined && leadSpecialistId !== null && String(leadSpecialistId).trim() !== "") {
    parsedLeadId = Number.parseInt(String(leadSpecialistId), 10);
    if (!Number.isInteger(parsedLeadId) || parsedLeadId <= 0) {
      res.status(400).json({ error: "Invalid leadSpecialistId" });
      return;
    }
    const [leadUser] = await db
      .select({ id: usersTable.id, branchId: usersTable.branchId })
      .from(usersTable)
      .where(eq(usersTable.id, parsedLeadId));
    if (!leadUser || (!isPrimaryAdmin(user) && leadUser.branchId !== user.branchId)) {
      res.status(404).json({ error: "Lead specialist not found" });
      return;
    }
  }

  const [program] = await db.insert(programsTable).values({
    name: name.trim(),
    nameAr: typeof nameAr === "string" && nameAr.trim() ? nameAr.trim() : null,
    type,
    description: typeof description === "string" && description.trim() ? description.trim() : null,
    descriptionAr: typeof descriptionAr === "string" && descriptionAr.trim() ? descriptionAr.trim() : null,
    leadSpecialistId: parsedLeadId,
  }).returning();

  res.status(201).json(await enrichProgram(program, user));
});

/* ── PUT /programs/:id ── */
router.put("/programs/:id", requireAuth, requireProgramsManage, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  if (!isPrimaryAdmin(user) && user.branchId == null) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const id = Number.parseInt(req.params.id as string, 10);
  if (!Number.isInteger(id) || id <= 0) { res.status(400).json({ error: "Invalid program ID" }); return; }

  const { name, nameAr, type, description, descriptionAr, leadSpecialistId } = (req.body ?? {}) as any;
  if (type !== undefined && !["language", "psychological"].includes(type)) {
    res.status(400).json({ error: "Type must be 'language' or 'psychological'" }); return;
  }

  const updateData: Record<string, unknown> = {};
  if (name !== undefined) updateData.name = String(name).trim();
  if (nameAr !== undefined) updateData.nameAr = nameAr ? String(nameAr).trim() : null;
  if (type !== undefined) updateData.type = type;
  if (description !== undefined) updateData.description = description ? String(description).trim() : null;
  if (descriptionAr !== undefined) updateData.descriptionAr = descriptionAr ? String(descriptionAr).trim() : null;
  if (leadSpecialistId !== undefined) {
    if (leadSpecialistId === null || String(leadSpecialistId).trim() === "") {
      updateData.leadSpecialistId = null;
    } else {
      const parsedLeadId = Number.parseInt(String(leadSpecialistId), 10);
      if (!Number.isInteger(parsedLeadId) || parsedLeadId <= 0) {
        res.status(400).json({ error: "Invalid leadSpecialistId" });
        return;
      }
      const [leadUser] = await db
        .select({ id: usersTable.id, branchId: usersTable.branchId })
        .from(usersTable)
        .where(eq(usersTable.id, parsedLeadId));
      if (!leadUser || (!isPrimaryAdmin(user) && leadUser.branchId !== user.branchId)) {
        res.status(404).json({ error: "Lead specialist not found" });
        return;
      }
      updateData.leadSpecialistId = parsedLeadId;
    }
  }

  const [program] = await db.update(programsTable).set(updateData).where(eq(programsTable.id, id)).returning();
  if (!program) { res.status(404).json({ error: "Program not found" }); return; }

  res.json(await enrichProgram(program, user));
});

/* ── DELETE /programs/:id ── */
router.delete("/programs/:id", requireAuth, requireProgramsManage, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  if (!isPrimaryAdmin(user) && user.branchId == null) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const id = Number.parseInt(req.params.id as string, 10);
  if (!Number.isInteger(id) || id <= 0) { res.status(400).json({ error: "Invalid program ID" }); return; }

  const [countResult] = await db
    .select({ count: sql<number>`CAST(count(*) AS INTEGER)` })
    .from(levelsTable)
    .where(eq(levelsTable.programId, id));

  if ((countResult?.count ?? 0) > 0) {
    res.status(409).json({
      error: "has_levels",
      count: countResult.count,
      message: `This program has ${countResult.count} level(s). Please remove them first.`,
    });
    return;
  }

  const [deleted] = await db.delete(programsTable).where(eq(programsTable.id, id)).returning({ id: programsTable.id });
  if (!deleted) { res.status(404).json({ error: "Program not found" }); return; }

  res.json({ message: "Program deleted successfully" });
});

export default router;
