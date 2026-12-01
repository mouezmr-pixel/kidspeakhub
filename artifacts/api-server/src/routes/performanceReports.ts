import { Router, type IRouter, type Request, type Response } from "express";
import { eq, desc } from "drizzle-orm";
import { db, performanceReportsTable, usersTable } from "@workspace/db";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { getAccessibleStudent, isPrimaryAdmin } from "../lib/ownership";

const router: IRouter = Router();

// GET /api/performance-reports/student/:studentId
router.get(
  "/performance-reports/student/:studentId",
  requireAuth,
  requireAccess({
    roles: ["admin", "parent", "teacher", "psychologist"],
    permission: ["performance_reports", "students", "evaluations"],
  }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const studentId = Number.parseInt(req.params.studentId as string, 10);
    if (Number.isNaN(studentId)) {
      res.status(400).json({ error: "Invalid studentId" });
      return;
    }

    const student = await getAccessibleStudent(user, studentId);
    if (!student) {
      res.status(404).json({ error: "Student not found" });
      return;
    }

    const reports = await db
      .select({
        id: performanceReportsTable.id,
        studentId: performanceReportsTable.studentId,
        period: performanceReportsTable.period,
        reportDate: performanceReportsTable.reportDate,
        status: performanceReportsTable.status,
        teacherId: performanceReportsTable.teacherId,
        teacherVocabNotes: performanceReportsTable.teacherVocabNotes,
        teacherStructureNotes: performanceReportsTable.teacherStructureNotes,
        teacherFluencyNotes: performanceReportsTable.teacherFluencyNotes,
        teacherSummary: performanceReportsTable.teacherSummary,
        teacherVocabScore: performanceReportsTable.teacherVocabScore,
        teacherStructureScore: performanceReportsTable.teacherStructureScore,
        teacherFluencyScore: performanceReportsTable.teacherFluencyScore,
        psychologistId: performanceReportsTable.psychologistId,
        fearReductionScore: performanceReportsTable.fearReductionScore,
        socialInitiativeScore: performanceReportsTable.socialInitiativeScore,
        selfConfidenceScore: performanceReportsTable.selfConfidenceScore,
        psychologistNotes: performanceReportsTable.psychologistNotes,
        psychologistSummary: performanceReportsTable.psychologistSummary,
        createdAt: performanceReportsTable.createdAt,
        updatedAt: performanceReportsTable.updatedAt,
        teacherName: usersTable.name,
      })
      .from(performanceReportsTable)
      .leftJoin(usersTable, eq(performanceReportsTable.teacherId, usersTable.id))
      .where(eq(performanceReportsTable.studentId, studentId))
      .orderBy(desc(performanceReportsTable.reportDate));

    // Enrich with psychologist name separately
    const enriched = await Promise.all(
      reports.map(async (r) => {
        let psychologistName: string | null = null;
        if (r.psychologistId) {
          const [psy] = await db
            .select({ name: usersTable.name })
            .from(usersTable)
            .where(eq(usersTable.id, r.psychologistId));
          psychologistName = psy?.name ?? null;
        }
        return { ...r, psychologistName };
      }),
    );

    res.json(enriched);
  },
);

// POST /api/performance-reports
router.post(
  "/performance-reports",
  requireAuth,
  requireAccess({
    roles: ["admin", "teacher", "psychologist"],
    permission: ["performance_reports", "students", "evaluations"],
  }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;

    const { studentId, period, reportDate } = req.body ?? {};
    const parsedStudentId = Number.parseInt(String(studentId ?? ""), 10);
    if (!Number.isInteger(parsedStudentId) || parsedStudentId <= 0 || !period || !reportDate) {
      res.status(400).json({ error: "studentId, period, reportDate required" });
      return;
    }

    const student = await getAccessibleStudent(user, parsedStudentId);
    if (!student) {
      res.status(404).json({ error: "Student not found" });
      return;
    }

    const [report] = await db
      .insert(performanceReportsTable)
      .values({
        studentId: parsedStudentId,
        period,
        reportDate,
        status: "draft",
        teacherId: user.role === "teacher" ? user.id : null,
        psychologistId: user.role === "psychologist" ? user.id : null,
      })
      .returning();

    res.status(201).json(report);
  },
);

// PUT /api/performance-reports/:id
router.put(
  "/performance-reports/:id",
  requireAuth,
  requireAccess({
    roles: ["admin", "teacher", "psychologist"],
    permission: ["performance_reports", "students", "evaluations"],
  }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;

    const reportId = Number.parseInt(req.params.id as string, 10);
    if (Number.isNaN(reportId)) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }

    const [existing] = await db
      .select()
      .from(performanceReportsTable)
      .where(eq(performanceReportsTable.id, reportId));
    if (!existing) {
      res.status(404).json({ error: "Report not found" });
      return;
    }

    const student = await getAccessibleStudent(user, existing.studentId);
    if (!student) {
      res.status(404).json({ error: "Report not found" });
      return;
    }

    if (!isPrimaryAdmin(user) && user.role === "teacher" && existing.teacherId != null && existing.teacherId !== user.id) {
      res.status(404).json({ error: "Report not found" });
      return;
    }
    if (
      !isPrimaryAdmin(user) &&
      user.role === "psychologist" &&
      existing.psychologistId != null &&
      existing.psychologistId !== user.id
    ) {
      res.status(404).json({ error: "Report not found" });
      return;
    }

    const {
      period,
      reportDate,
      status,
      teacherVocabNotes,
      teacherStructureNotes,
      teacherFluencyNotes,
      teacherSummary,
      teacherVocabScore,
      teacherStructureScore,
      teacherFluencyScore,
      fearReductionScore,
      socialInitiativeScore,
      selfConfidenceScore,
      psychologistNotes,
      psychologistSummary,
    } = req.body ?? {};

    const updates: Record<string, unknown> = { updatedAt: new Date() };

    if (period !== undefined) updates.period = period;
    if (reportDate !== undefined) updates.reportDate = reportDate;
    if (status !== undefined) updates.status = status;

    if (user.role === "teacher" || user.role === "admin") {
      if (teacherVocabNotes !== undefined) updates.teacherVocabNotes = teacherVocabNotes;
      if (teacherStructureNotes !== undefined) updates.teacherStructureNotes = teacherStructureNotes;
      if (teacherFluencyNotes !== undefined) updates.teacherFluencyNotes = teacherFluencyNotes;
      if (teacherSummary !== undefined) updates.teacherSummary = teacherSummary;
      if (teacherVocabScore !== undefined) updates.teacherVocabScore = teacherVocabScore;
      if (teacherStructureScore !== undefined) updates.teacherStructureScore = teacherStructureScore;
      if (teacherFluencyScore !== undefined) updates.teacherFluencyScore = teacherFluencyScore;
      if (user.role === "teacher") updates.teacherId = user.id;
    }

    if (user.role === "psychologist" || user.role === "admin") {
      if (fearReductionScore !== undefined) updates.fearReductionScore = fearReductionScore;
      if (socialInitiativeScore !== undefined) updates.socialInitiativeScore = socialInitiativeScore;
      if (selfConfidenceScore !== undefined) updates.selfConfidenceScore = selfConfidenceScore;
      if (psychologistNotes !== undefined) updates.psychologistNotes = psychologistNotes;
      if (psychologistSummary !== undefined) updates.psychologistSummary = psychologistSummary;
      if (user.role === "psychologist") updates.psychologistId = user.id;
    }

    const [updated] = await db
      .update(performanceReportsTable)
      .set(updates)
      .where(eq(performanceReportsTable.id, reportId))
      .returning();

    if (!updated) {
      res.status(404).json({ error: "Report not found" });
      return;
    }
    res.json(updated);
  },
);

export default router;
