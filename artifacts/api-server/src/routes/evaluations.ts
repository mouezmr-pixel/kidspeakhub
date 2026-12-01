import { Router, type IRouter, type Request, type Response } from "express";
import { eq, and, inArray } from "drizzle-orm";
import { db, evaluationsTable } from "@workspace/db";
import { CreateEvaluationBody, ListEvaluationsQueryParams, UpdateEvaluationParams, DeleteEvaluationParams } from "@workspace/api-zod";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { getAccessibleStudent, getAccessibleStudentIds } from "../lib/ownership";

const router: IRouter = Router();

function calcProgressScore(speakingScore: number, confidenceScore: number, participationScore: number): number {
  return Math.round(((speakingScore + confidenceScore + participationScore) / 30) * 100 * 10) / 10;
}

router.get(
  "/evaluations",
  requireAuth,
  requireAccess({
    roles: ["admin", "branch_manager", "teacher", "psychologist", "parent"],
    permission: "evaluations",
  }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const params = ListEvaluationsQueryParams.safeParse(req.query);

    if (params.success && params.data.studentId) {
      const student = await getAccessibleStudent(user, params.data.studentId);
      if (!student) {
        res.status(404).json({ error: "Student not found" });
        return;
      }
      const evals = await db
        .select()
        .from(evaluationsTable)
        .where(
          params.data.weekNumber
            ? and(
                eq(evaluationsTable.studentId, params.data.studentId),
                eq(evaluationsTable.weekNumber, params.data.weekNumber),
              )
            : eq(evaluationsTable.studentId, params.data.studentId),
        )
        .orderBy(evaluationsTable.weekNumber);

      res.json(evals.map((e) => ({
        ...e,
        progressScore: parseFloat(e.progressScore?.toString() ?? "0"),
        createdAt: e.createdAt.toISOString(),
      })));
      return;
    }

    const accessibleIds = await getAccessibleStudentIds(user);
    if (accessibleIds !== null && accessibleIds.length === 0) {
      res.json([]);
      return;
    }

    const conditions = [];
    if (accessibleIds !== null) {
      conditions.push(inArray(evaluationsTable.studentId, accessibleIds));
    }
    if (params.success && params.data.weekNumber) {
      conditions.push(eq(evaluationsTable.weekNumber, params.data.weekNumber));
    }

    const evals = await db
      .select()
      .from(evaluationsTable)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(evaluationsTable.weekNumber);

    res.json(evals.map((e) => ({
      ...e,
      progressScore: parseFloat(e.progressScore?.toString() ?? "0"),
      createdAt: e.createdAt.toISOString(),
    })));
  },
);

router.post(
  "/evaluations",
  requireAuth,
  requireAccess({ roles: ["admin", "branch_manager", "teacher"], permission: "evaluations" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const parsed = CreateEvaluationBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    const student = await getAccessibleStudent(user, parsed.data.studentId);
    if (!student) {
      res.status(404).json({ error: "Student not found" });
      return;
    }

    const progressScore = calcProgressScore(parsed.data.speakingScore, parsed.data.confidenceScore, parsed.data.participationScore);

    const [evaluation] = await db.insert(evaluationsTable).values({
      studentId: parsed.data.studentId,
      weekNumber: parsed.data.weekNumber,
      sessionDate: parsed.data.sessionDate instanceof Date ? parsed.data.sessionDate.toISOString().split("T")[0] : String(parsed.data.sessionDate),
      speakingScore: parsed.data.speakingScore,
      confidenceScore: parsed.data.confidenceScore,
      participationScore: parsed.data.participationScore,
      progressScore: progressScore,
      teacherNotes: parsed.data.teacherNotes ?? null,
    }).returning();

    if (!evaluation) {
      res.status(500).json({ error: "Failed to create evaluation" });
      return;
    }

    res.status(201).json({
      ...evaluation,
      progressScore: parseFloat(evaluation.progressScore?.toString() ?? "0"),
      createdAt: evaluation.createdAt.toISOString(),
    });
  },
);

router.put(
  "/evaluations/:id",
  requireAuth,
  requireAccess({ roles: ["admin", "branch_manager", "teacher"], permission: "evaluations" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const params = UpdateEvaluationParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const parsed = CreateEvaluationBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    const [existing] = await db
      .select()
      .from(evaluationsTable)
      .where(eq(evaluationsTable.id, params.data.id));
    if (!existing) {
      res.status(404).json({ error: "Evaluation not found" });
      return;
    }

    const existingStudent = await getAccessibleStudent(user, existing.studentId);
    const targetStudent =
      parsed.data.studentId === existing.studentId
        ? existingStudent
        : await getAccessibleStudent(user, parsed.data.studentId);
    if (!existingStudent || !targetStudent) {
      res.status(404).json({ error: "Evaluation not found" });
      return;
    }

    const progressScore = calcProgressScore(parsed.data.speakingScore, parsed.data.confidenceScore, parsed.data.participationScore);

    const [evaluation] = await db.update(evaluationsTable).set({
      studentId: parsed.data.studentId,
      weekNumber: parsed.data.weekNumber,
      sessionDate: parsed.data.sessionDate instanceof Date ? parsed.data.sessionDate.toISOString().split("T")[0] : String(parsed.data.sessionDate),
      speakingScore: parsed.data.speakingScore,
      confidenceScore: parsed.data.confidenceScore,
      participationScore: parsed.data.participationScore,
      progressScore: progressScore,
      teacherNotes: parsed.data.teacherNotes ?? null,
    }).where(eq(evaluationsTable.id, params.data.id)).returning();

    if (!evaluation) {
      res.status(404).json({ error: "Evaluation not found" });
      return;
    }

    res.json({
      ...evaluation,
      progressScore: parseFloat(evaluation.progressScore?.toString() ?? "0"),
      createdAt: evaluation.createdAt.toISOString(),
    });
  },
);

router.delete(
  "/evaluations/:id",
  requireAuth,
  requireAccess({ roles: ["admin", "branch_manager", "teacher"], permission: "evaluations" }),
  async (req: Request, res: Response): Promise<void> => {
    const user = (req as Request & { user: AuthUser }).user;
    const params = DeleteEvaluationParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }

    const [existing] = await db
      .select()
      .from(evaluationsTable)
      .where(eq(evaluationsTable.id, params.data.id));
    if (!existing) {
      res.status(404).json({ error: "Evaluation not found" });
      return;
    }

    const student = await getAccessibleStudent(user, existing.studentId);
    if (!student) {
      res.status(404).json({ error: "Evaluation not found" });
      return;
    }

    await db.delete(evaluationsTable).where(eq(evaluationsTable.id, params.data.id));
    res.json({ message: "Evaluation deleted successfully" });
  },
);

export default router;
