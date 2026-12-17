import { Router, type IRouter, type Request, type Response } from "express";
import { eq, sql, and, gte, lte, lt, desc, count, ne, isNotNull, or, inArray, notInArray, type SQL } from "drizzle-orm";
import { db, roundMoney, studentsTable, usersTable, levelsTable, evaluationsTable, paymentsTable, paymentTransactionsTable, expensesTable, observationsTable } from "@workspace/db";
import { registrationRequestsTable } from "@workspace/db/schema";
import { monthOf } from "@workspace/db/helpers";
import { requireAuth, requireAccess, type AuthUser } from "../middlewares/auth";
import { isPrimaryAdmin } from "../lib/ownership";

const router: IRouter = Router();

const requireDashboardAdmin = requireAccess({
  roles: ["admin", "accountant", "branch_manager"],
  permission: "dashboard",
});
const requireDashboardRevenue = requireAccess({
  roles: ["admin", "accountant", "branch_manager"],
  permission: ["revenue", "dashboard"],
});
const requireDashboardPerformance = requireAccess({
  roles: ["admin", "branch_manager"],
  permission: "performance",
});
const requireDashboardBehavioral = requireAccess({
  roles: ["admin", "psychologist", "branch_manager"],
  permission: "behavioral",
});
const requireDashboardPendingPayments = requireAccess({
  roles: ["admin", "accountant", "branch_manager"],
  permission: ["payments", "dashboard", "revenue"],
});

function isBranchScoped(user: AuthUser): boolean {
  return !isPrimaryAdmin(user);
}

async function getBranchStudentIds(branchId: number): Promise<number[]> {
  const rows = await db
    .select({ id: studentsTable.id })
    .from(studentsTable)
    .where(eq(studentsTable.branchId, branchId));
  return rows.map((r) => r.id);
}

router.get("/dashboard/admin", requireAuth, requireDashboardAdmin, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const scoped = isBranchScoped(user);

  if (scoped && !user.branchId) {
    res.json({
      totalStudents: 0,
      activeStudents: 0,
      stoppedStudents: 0,
      graduatedStudents: 0,
      pendingRegistrations: 0,
      totalRevenue: 0,
      pendingRevenue: 0,
      totalLevels: 0,
      totalTeachers: 0,
      totalParents: 0,
      averageProgressScore: null,
      recentEvaluationsCount: 0,
      overduePaymentsCount: 0,
      studentsByLevel: [],
      revenueByMonth: [],
    });
    return;
  }

  const branchId = scoped ? user.branchId! : null;
  const branchStudentIds = branchId !== null ? await getBranchStudentIds(branchId) : null;
  const hasBranchStudents = branchStudentIds === null || branchStudentIds.length > 0;

  const studentBranchCond: SQL | undefined = branchId !== null ? eq(studentsTable.branchId, branchId) : undefined;
  const teacherCond = branchId !== null
    ? and(eq(usersTable.role, "teacher"), eq(usersTable.branchId, branchId))
    : eq(usersTable.role, "teacher");
  const parentCond = branchId !== null
    ? and(eq(usersTable.role, "parent"), eq(usersTable.branchId, branchId))
    : eq(usersTable.role, "parent");

  const paymentStudentCond: SQL | undefined =
    branchStudentIds !== null && branchStudentIds.length > 0
      ? inArray(paymentsTable.studentId, branchStudentIds)
      : undefined;
  const evalStudentCond: SQL | undefined =
    branchStudentIds !== null && branchStudentIds.length > 0
      ? inArray(evaluationsTable.studentId, branchStudentIds)
      : undefined;

  const todayStr = new Date().toISOString().slice(0, 10);
  const overdueBaseCond = or(
    eq(paymentsTable.status, "overdue"),
    and(
      or(eq(paymentsTable.status, "pending"), eq(paymentsTable.status, "partially_paid")),
      lt(paymentsTable.dueDate, todayStr)
    )
  );

  const [
    [studentCount],
    [teacherCount],
    [parentCount],
    [levelCount],
    [overdueCount],
    [recentEvalCount],
    [revenue],
    [avgProgress],
    [activeCount],
    [stoppedCount],
    [graduatedCount],
    [pendingRegCount],
  ] = await Promise.all([
    db.select({ count: count() }).from(studentsTable).where(studentBranchCond),
    db.select({ count: count() }).from(usersTable).where(teacherCond),
    db.select({ count: count() }).from(usersTable).where(parentCond),
    db.select({ count: count() }).from(levelsTable),
    hasBranchStudents
      ? db.select({ count: count() }).from(paymentsTable).where(
          paymentStudentCond ? and(paymentStudentCond, overdueBaseCond) : overdueBaseCond
        )
      : Promise.resolve([{ count: 0 }]),
    hasBranchStudents
      ? db.select({ count: count() }).from(evaluationsTable).where(evalStudentCond)
      : Promise.resolve([{ count: 0 }]),
    hasBranchStudents
      ? db.select({
          total: sql<number>`CAST(SUM(CAST(${paymentsTable.amountPaid} AS REAL)) AS REAL)`,
          pending: sql<number>`CAST(SUM(
            CASE
              WHEN ${paymentsTable.status} IN ('cancelled', 'refunded') THEN 0
              WHEN (CAST(${paymentsTable.amountDue} AS REAL) - COALESCE(CAST(${paymentsTable.discount} AS REAL), 0) - CAST(${paymentsTable.amountPaid} AS REAL)) > 0
                THEN (CAST(${paymentsTable.amountDue} AS REAL) - COALESCE(CAST(${paymentsTable.discount} AS REAL), 0) - CAST(${paymentsTable.amountPaid} AS REAL))
              ELSE 0
            END
          ) AS REAL)`,
        }).from(paymentsTable).where(paymentStudentCond)
      : Promise.resolve([{ total: 0, pending: 0 }]),
    hasBranchStudents
      ? db.select({
          avg: sql<number>`CAST(AVG(CAST(${evaluationsTable.progressScore} AS REAL)) AS REAL)`,
        }).from(evaluationsTable).where(evalStudentCond)
      : Promise.resolve([{ avg: null }]),
    db.select({ count: count() }).from(studentsTable).where(
      studentBranchCond ? and(studentBranchCond, eq(studentsTable.status, "active")) : eq(studentsTable.status, "active")
    ),
    db.select({ count: count() }).from(studentsTable).where(
      studentBranchCond ? and(studentBranchCond, eq(studentsTable.status, "stopped")) : eq(studentsTable.status, "stopped")
    ),
    db.select({ count: count() }).from(studentsTable).where(
      studentBranchCond ? and(studentBranchCond, eq(studentsTable.status, "graduated")) : eq(studentsTable.status, "graduated")
    ),
    // registrationRequestsTable has no branchId column — return 0 for branch-scoped users
    scoped
      ? Promise.resolve([{ count: 0 }])
      : db.select({ count: count() }).from(registrationRequestsTable).where(eq(registrationRequestsTable.status, "pending")),
  ]);

  const studentsByLevel = await db
    .select({
      levelId: studentsTable.levelId,
      levelName: levelsTable.name,
      count: count(),
    })
    .from(studentsTable)
    .innerJoin(levelsTable, eq(studentsTable.levelId, levelsTable.id))
    .where(
      studentBranchCond
        ? and(studentBranchCond, isNotNull(studentsTable.levelId))
        : isNotNull(studentsTable.levelId)
    )
    .groupBy(studentsTable.levelId, levelsTable.name);

  let revenueByMonth: { month: string; revenue: number }[] = [];
  if (hasBranchStudents) {
    const [txRows, legacyRows] = await Promise.all([
      db
        .select({
          transactionDate: paymentTransactionsTable.transactionDate,
          amount: paymentTransactionsTable.amount,
        })
        .from(paymentTransactionsTable)
        .innerJoin(paymentsTable, eq(paymentTransactionsTable.paymentId, paymentsTable.id))
        .where(paymentStudentCond),
      db
        .select({
          amountPaid: paymentsTable.amountPaid,
          paidAt: paymentsTable.paidAt,
          dueDate: paymentsTable.dueDate,
          createdAt: paymentsTable.createdAt,
        })
        .from(paymentsTable)
        .where(
          paymentStudentCond
            ? and(
                paymentStudentCond,
                sql`CAST(${paymentsTable.amountPaid} AS REAL) > 0`,
                sql`NOT EXISTS (SELECT 1 FROM payment_transactions pt WHERE pt.payment_id = ${paymentsTable.id})`,
              )
            : and(
                sql`CAST(${paymentsTable.amountPaid} AS REAL) > 0`,
                sql`NOT EXISTS (SELECT 1 FROM payment_transactions pt WHERE pt.payment_id = ${paymentsTable.id})`,
              ),
        ),
    ]);

    const monthTotals = new Map<string, number>();
    for (const row of txRows) {
      const m = String(row.transactionDate || "").slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(m)) {
        monthTotals.set(m, roundMoney((monthTotals.get(m) ?? 0) + roundMoney(row.amount)));
      }
    }
    for (const row of legacyRows) {
      const d = row.paidAt instanceof Date
        ? row.paidAt.toISOString().slice(0, 7)
        : String(row.dueDate || row.createdAt || "").slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(d)) {
        monthTotals.set(d, roundMoney((monthTotals.get(d) ?? 0) + roundMoney(row.amountPaid)));
      }
    }
    revenueByMonth = Array.from(monthTotals.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, revenue]) => ({ month, revenue }));
  }

  res.json({
    totalStudents: studentCount?.count ?? 0,
    activeStudents: activeCount?.count ?? 0,
    stoppedStudents: stoppedCount?.count ?? 0,
    graduatedStudents: graduatedCount?.count ?? 0,
    pendingRegistrations: pendingRegCount?.count ?? 0,
    totalRevenue: roundMoney(revenue?.total ?? 0),
    pendingRevenue: roundMoney(revenue?.pending ?? 0),
    totalLevels: levelCount?.count ?? 0,
    totalTeachers: teacherCount?.count ?? 0,
    totalParents: parentCount?.count ?? 0,
    averageProgressScore: avgProgress?.avg ?? null,
    recentEvaluationsCount: recentEvalCount?.count ?? 0,
    overduePaymentsCount: overdueCount?.count ?? 0,
    studentsByLevel: studentsByLevel.map((s) => ({
      levelId: s.levelId!,
      levelName: s.levelName ?? "Unknown",
      count: s.count,
    })),
    revenueByMonth,
  });
});

router.get("/dashboard/revenue", requireAuth, requireDashboardRevenue, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const scoped = isBranchScoped(user);

  const rawMonth = (req.query.month as string) || new Date().toISOString().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(rawMonth)) {
    res.status(400).json({ error: "Invalid month format (expected YYYY-MM)" });
    return;
  }
  const month = rawMonth;
  const [year, monthNum] = month.split("-").map(Number);
  if (monthNum < 1 || monthNum > 12) {
    res.status(400).json({ error: "Invalid month number" });
    return;
  }
  const startDate = `${year}-${String(monthNum).padStart(2, "0")}-01`;
  const daysInMonth = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  const endDate = `${year}-${String(monthNum).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;

  if (scoped && !user.branchId) {
    res.json({
      month,
      totalCollected: 0,
      totalDue: 0,
      totalExpenses: 0,
      netRevenue: 0,
      revenueByLevel: [],
      paymentStatusBreakdown: { paid: 0, partially_paid: 0, overdue: 0, pending: 0 },
    });
    return;
  }

  const branchStudentIds = scoped ? await getBranchStudentIds(user.branchId!) : null;
  const hasBranchStudents = branchStudentIds === null || branchStudentIds.length > 0;

  const dueBaseRange = and(
    gte(paymentsTable.dueDate, startDate),
    lte(paymentsTable.dueDate, endDate),
    notInArray(paymentsTable.status, ["cancelled", "refunded"]),
  );
  const dueWhere =
    branchStudentIds !== null && branchStudentIds.length > 0
      ? and(dueBaseRange, inArray(paymentsTable.studentId, branchStudentIds))
      : dueBaseRange;

  const txRangeCond = and(
    gte(paymentTransactionsTable.transactionDate, startDate),
    lte(paymentTransactionsTable.transactionDate, endDate),
    branchStudentIds !== null && branchStudentIds.length > 0
      ? inArray(paymentsTable.studentId, branchStudentIds)
      : undefined,
  );

  const legacyCollectedCond = and(
    gte(paymentsTable.dueDate, startDate),
    lte(paymentsTable.dueDate, endDate),
    sql`CAST(${paymentsTable.amountPaid} AS REAL) > 0`,
    sql`NOT EXISTS (SELECT 1 FROM payment_transactions pt WHERE pt.payment_id = ${paymentsTable.id})`,
    branchStudentIds !== null && branchStudentIds.length > 0
      ? inArray(paymentsTable.studentId, branchStudentIds)
      : undefined,
  );

  const expenseWhere = scoped
    ? and(
        eq(expensesTable.branchId, user.branchId!),
        gte(expensesTable.expenseDate, startDate),
        lte(expensesTable.expenseDate, endDate),
      )
    : and(
        gte(expensesTable.expenseDate, startDate),
        lte(expensesTable.expenseDate, endDate),
      );

  const [dueTotals, txCollectedTotals, legacyCollectedTotals, dueByLevel, txByLevel, legacyByLevel, statusCounts, [expenseTotal]] = await Promise.all([
    hasBranchStudents
      ? db
          .select({
            due: sql<number>`CAST(SUM(CASE WHEN (CAST(${paymentsTable.amountDue} AS REAL) - COALESCE(CAST(${paymentsTable.discount} AS REAL), 0)) > 0 THEN (CAST(${paymentsTable.amountDue} AS REAL) - COALESCE(CAST(${paymentsTable.discount} AS REAL), 0)) ELSE 0 END) AS REAL)`,
          })
          .from(paymentsTable)
          .where(dueWhere)
      : Promise.resolve([{ due: 0 }]),

    hasBranchStudents
      ? db
          .select({
            collected: sql<number>`CAST(SUM(CAST(${paymentTransactionsTable.amount} AS REAL)) AS REAL)`,
          })
          .from(paymentTransactionsTable)
          .innerJoin(paymentsTable, eq(paymentTransactionsTable.paymentId, paymentsTable.id))
          .where(txRangeCond)
      : Promise.resolve([{ collected: 0 }]),

    hasBranchStudents
      ? db
          .select({
            collected: sql<number>`CAST(SUM(CAST(${paymentsTable.amountPaid} AS REAL)) AS REAL)`,
          })
          .from(paymentsTable)
          .where(legacyCollectedCond)
      : Promise.resolve([{ collected: 0 }]),

    hasBranchStudents
      ? db
          .select({
            levelId: paymentsTable.levelId,
            levelName: levelsTable.name,
            due: sql<number>`CAST(SUM(CASE WHEN (CAST(${paymentsTable.amountDue} AS REAL) - COALESCE(CAST(${paymentsTable.discount} AS REAL), 0)) > 0 THEN (CAST(${paymentsTable.amountDue} AS REAL) - COALESCE(CAST(${paymentsTable.discount} AS REAL), 0)) ELSE 0 END) AS REAL)`,
          })
          .from(paymentsTable)
          .innerJoin(levelsTable, eq(paymentsTable.levelId, levelsTable.id))
          .where(and(dueWhere, isNotNull(paymentsTable.levelId)))
          .groupBy(paymentsTable.levelId, levelsTable.name)
      : Promise.resolve([]),

    hasBranchStudents
      ? db
          .select({
            levelId: paymentsTable.levelId,
            levelName: levelsTable.name,
            collected: sql<number>`CAST(SUM(CAST(${paymentTransactionsTable.amount} AS REAL)) AS REAL)`,
          })
          .from(paymentTransactionsTable)
          .innerJoin(paymentsTable, eq(paymentTransactionsTable.paymentId, paymentsTable.id))
          .innerJoin(levelsTable, eq(paymentsTable.levelId, levelsTable.id))
          .where(and(txRangeCond, isNotNull(paymentsTable.levelId)))
          .groupBy(paymentsTable.levelId, levelsTable.name)
      : Promise.resolve([]),

    hasBranchStudents
      ? db
          .select({
            levelId: paymentsTable.levelId,
            levelName: levelsTable.name,
            collected: sql<number>`CAST(SUM(CAST(${paymentsTable.amountPaid} AS REAL)) AS REAL)`,
          })
          .from(paymentsTable)
          .innerJoin(levelsTable, eq(paymentsTable.levelId, levelsTable.id))
          .where(and(legacyCollectedCond, isNotNull(paymentsTable.levelId)))
          .groupBy(paymentsTable.levelId, levelsTable.name)
      : Promise.resolve([]),

    hasBranchStudents
      ? db
          .select({
            paid: sql<number>`CAST(SUM(CASE WHEN ${paymentsTable.status} = 'paid' THEN 1 ELSE 0 END) AS INTEGER)`,
            partially_paid: sql<number>`CAST(SUM(CASE WHEN ${paymentsTable.status} = 'partially_paid' THEN 1 ELSE 0 END) AS INTEGER)`,
            overdue: sql<number>`CAST(SUM(CASE WHEN ${paymentsTable.status} = 'overdue' THEN 1 ELSE 0 END) AS INTEGER)`,
            pending: sql<number>`CAST(SUM(CASE WHEN ${paymentsTable.status} = 'pending' THEN 1 ELSE 0 END) AS INTEGER)`,
          })
          .from(paymentsTable)
          .where(dueWhere)
      : Promise.resolve([{ paid: 0, partially_paid: 0, overdue: 0, pending: 0 }]),

    db
      .select({
        total: sql<number>`CAST(SUM(CAST(${expensesTable.amount} AS REAL)) AS REAL)`,
      })
      .from(expensesTable)
      .where(expenseWhere),
  ]);

  const totalCollected = roundMoney(roundMoney(txCollectedTotals[0]?.collected ?? 0) + roundMoney(legacyCollectedTotals[0]?.collected ?? 0));
  const totalDue = roundMoney(dueTotals[0]?.due ?? 0);
  const totalExpenses = roundMoney(expenseTotal?.total ?? 0);
  const statusBreakdown = statusCounts[0] ?? { paid: 0, partially_paid: 0, overdue: 0, pending: 0 };

  const levelMap = new Map<number, { levelId: number; levelName: string; collected: number; due: number }>();
  for (const r of dueByLevel) {
    if (r.levelId == null) continue;
    levelMap.set(r.levelId, {
      levelId: r.levelId,
      levelName: r.levelName ?? "Unknown",
      collected: 0,
      due: roundMoney(r.due ?? 0),
    });
  }
  for (const r of [...txByLevel, ...legacyByLevel]) {
    if (r.levelId == null) continue;
    const entry = levelMap.get(r.levelId) ?? {
      levelId: r.levelId,
      levelName: r.levelName ?? "Unknown",
      collected: 0,
      due: 0,
    };
    entry.collected = roundMoney(entry.collected + roundMoney(r.collected ?? 0));
    levelMap.set(r.levelId, entry);
  }

  res.json({
    month,
    totalCollected,
    totalDue,
    totalExpenses,
    netRevenue: roundMoney(totalCollected - totalExpenses),
    revenueByLevel: Array.from(levelMap.values()),
    paymentStatusBreakdown: {
      paid: statusBreakdown.paid ?? 0,
      partially_paid: statusBreakdown.partially_paid ?? 0,
      overdue: statusBreakdown.overdue ?? 0,
      pending: statusBreakdown.pending ?? 0,
    },
  });
});

router.get("/dashboard/performance", requireAuth, requireDashboardPerformance, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const scoped = isBranchScoped(user);

  if (scoped && !user.branchId) {
    res.json({
      overallAverageScore: null,
      topPerformers: [],
      behavioralFlagCounts: { fear: 0, shyness: 0, high_potential: 0 },
      scoreBreakdown: { averageSpeaking: null, averageConfidence: null, averageParticipation: null },
    });
    return;
  }

  const branchStudentIds = scoped ? await getBranchStudentIds(user.branchId!) : null;
  if (branchStudentIds !== null && branchStudentIds.length === 0) {
    res.json({
      overallAverageScore: null,
      topPerformers: [],
      behavioralFlagCounts: { fear: 0, shyness: 0, high_potential: 0 },
      scoreBreakdown: { averageSpeaking: null, averageConfidence: null, averageParticipation: null },
    });
    return;
  }

  const evalWhere = branchStudentIds !== null ? inArray(evaluationsTable.studentId, branchStudentIds) : undefined;
  const studentWhere = scoped ? eq(studentsTable.branchId, user.branchId!) : undefined;

  const [scoreBreakdown, topPerformers, students] = await Promise.all([
    db
      .select({
        avgSpeaking: sql<number>`CAST(AVG(${evaluationsTable.speakingScore}) AS REAL)`,
        avgConfidence: sql<number>`CAST(AVG(${evaluationsTable.confidenceScore}) AS REAL)`,
        avgParticipation: sql<number>`CAST(AVG(${evaluationsTable.participationScore}) AS REAL)`,
        overallAvg: sql<number>`CAST(AVG(CAST(${evaluationsTable.progressScore} AS REAL)) AS REAL)`,
      })
      .from(evaluationsTable)
      .where(evalWhere),

    db
      .select({
        studentId: evaluationsTable.studentId,
        studentName: studentsTable.name,
        levelName: levelsTable.name,
        avgScore: sql<number>`CAST(AVG(CAST(${evaluationsTable.progressScore} AS REAL)) AS REAL)`,
      })
      .from(evaluationsTable)
      .innerJoin(studentsTable, eq(evaluationsTable.studentId, studentsTable.id))
      .leftJoin(levelsTable, eq(studentsTable.levelId, levelsTable.id))
      .where(evalWhere)
      .groupBy(evaluationsTable.studentId, studentsTable.name, levelsTable.name)
      .orderBy(sql`AVG(CAST(${evaluationsTable.progressScore} AS REAL)) DESC`)
      .limit(5),

    db
      .select({ id: studentsTable.id, behavioralFlags: studentsTable.behavioralFlags })
      .from(studentsTable)
      .where(studentWhere),
  ]);

  const scores = scoreBreakdown[0];

  const flagCounts = { fear: 0, shyness: 0, high_potential: 0 };
  for (const s of students) {
    if (s.behavioralFlags.includes("fear")) flagCounts.fear++;
    if (s.behavioralFlags.includes("shyness")) flagCounts.shyness++;
    if (s.behavioralFlags.includes("high_potential")) flagCounts.high_potential++;
  }

  res.json({
    overallAverageScore: scores?.overallAvg ?? null,
    topPerformers: topPerformers.map((t) => ({
      studentId: t.studentId,
      studentName: t.studentName ?? "Unknown",
      progressScore: Math.round((t.avgScore ?? 0) * 10) / 10,
      levelName: t.levelName ?? null,
    })),
    behavioralFlagCounts: flagCounts,
    scoreBreakdown: {
      averageSpeaking: scores?.avgSpeaking ?? null,
      averageConfidence: scores?.avgConfidence ?? null,
      averageParticipation: scores?.avgParticipation ?? null,
    },
  });
});

router.get("/dashboard/behavioral", requireAuth, requireDashboardBehavioral, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const scoped = isBranchScoped(user);

  if (scoped && !user.branchId) {
    res.json([]);
    return;
  }

  const students = (await db
    .select({
      id: studentsTable.id,
      name: studentsTable.name,
      levelId: studentsTable.levelId,
      behavioralFlags: studentsTable.behavioralFlags,
    })
    .from(studentsTable)
    .where(scoped ? eq(studentsTable.branchId, user.branchId!) : undefined)
  ).filter(s => s.behavioralFlags.length > 0);

  if (students.length === 0) {
    res.json([]);
    return;
  }

  const flaggedIds = students.map(s => s.id);
  const levelsMap = await db.select({ id: levelsTable.id, name: levelsTable.name }).from(levelsTable);

  const evals = await db
    .select({
      studentId: evaluationsTable.studentId,
      progressScore: evaluationsTable.progressScore,
    })
    .from(evaluationsTable)
    .where(inArray(evaluationsTable.studentId, flaggedIds));

  const studentScores: Map<number, number[]> = new Map();
  evals.forEach(e => {
    const scores = studentScores.get(e.studentId) ?? [];
    scores.push(parseFloat(e.progressScore?.toString() ?? "0"));
    studentScores.set(e.studentId, scores);
  });

  const observations = await db
    .select({
      id: observationsTable.id,
      studentId: observationsTable.studentId,
      authorId: observationsTable.authorId,
      authorName: usersTable.name,
      content: observationsTable.content,
      observationType: observationsTable.observationType,
      createdAt: observationsTable.createdAt,
    })
    .from(observationsTable)
    .leftJoin(usersTable, eq(observationsTable.authorId, usersTable.id))
    .where(inArray(observationsTable.studentId, flaggedIds))
    .orderBy(desc(observationsTable.createdAt));

  const result = students.map(s => {
    const scores = studentScores.get(s.id) ?? [];
    const avgScore = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
    return {
      studentId: s.id,
      studentName: s.name,
      levelName: s.levelId ? levelsMap.find(l => l.id === s.levelId)?.name ?? null : null,
      behavioralFlags: s.behavioralFlags,
      latestProgressScore: avgScore,
      observations: observations
        .filter(o => o.studentId === s.id)
        .map(o => ({ ...o, authorName: o.authorName ?? "Unknown", createdAt: o.createdAt.toISOString() })),
    };
  });

  res.json(result);
});

router.get("/dashboard/pending-payments", requireAuth, requireDashboardPendingPayments, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  const scoped = isBranchScoped(user);

  if (scoped && !user.branchId) {
    res.json([]);
    return;
  }

  const branchStudentIds = scoped ? await getBranchStudentIds(user.branchId!) : null;
  if (branchStudentIds !== null && branchStudentIds.length === 0) {
    res.json([]);
    return;
  }

  const payments = await db
    .select()
    .from(paymentsTable)
    .where(
      branchStudentIds !== null
        ? and(notInArray(paymentsTable.status, ["paid", "cancelled", "refunded"]), inArray(paymentsTable.studentId, branchStudentIds))
        : notInArray(paymentsTable.status, ["paid", "cancelled", "refunded"])
    )
    .orderBy(paymentsTable.dueDate);

  const studentsMap = await db
    .select({ id: studentsTable.id, name: studentsTable.name })
    .from(studentsTable)
    .where(scoped ? eq(studentsTable.branchId, user.branchId!) : undefined);
  const levelsMap = await db.select({ id: levelsTable.id, name: levelsTable.name }).from(levelsTable);

  const now = new Date();
  const result = payments.map(p => {
    const amountDue = roundMoney(p.amountDue);
    const discount = roundMoney(p.discount ?? 0);
    const amountPaid = roundMoney(p.amountPaid);
    const netTotal = roundMoney(Math.max(0, amountDue - discount));
    const balance = roundMoney(Math.max(0, netTotal - amountPaid));
    const dueDate = new Date(p.dueDate);
    const daysOverdue = p.status === "overdue" ? Math.floor((now.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24)) : null;

    return {
      paymentId: p.id,
      studentId: p.studentId,
      studentName: studentsMap.find(s => s.id === p.studentId)?.name ?? "Unknown",
      levelName: p.levelId ? levelsMap.find(l => l.id === p.levelId)?.name ?? null : null,
      amountDue,
      discount,
      netTotal,
      amountPaid,
      balance,
      status: p.status,
      dueDate: p.dueDate,
      daysOverdue,
    };
  });

  res.json(result);
});

export default router;
