import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  academicRecords,
  faculty,
  knowledgeGaps,
  learningRecommendations,
  students,
  subjects,
  systemSettings,
  uploadHistory,
  type GapSeverity,
  type PerformanceLevel,
} from '../db/schema.ts';
import { getRecommendationsForGap } from './recommendations.ts';
import type {
  DashboardAnalytics,
  DepartmentStat,
  StudentPerformanceSummary,
  StudentPortalData,
  SubjectStat,
  ThresholdSettings,
} from '../types/academic.ts';

export async function getThresholds(): Promise<ThresholdSettings> {
  try {
    const existing = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, 'gap_thresholds'))
      .limit(1);

    if (existing.length > 0) {
      return {
        goodThreshold: Number(existing[0].goodThreshold),
        moderateThreshold: Number(existing[0].moderateThreshold),
        updatedBy: existing[0].updatedBy,
        updatedAt: existing[0].updatedAt?.toISOString() ?? null,
      };
    }

    const [created] = await db
      .insert(systemSettings)
      .values({
        key: 'gap_thresholds',
        goodThreshold: 75,
        moderateThreshold: 50,
        updatedBy: 'System Default',
      })
      .onConflictDoNothing()
      .returning();

    if (created) {
      return {
        goodThreshold: Number(created.goodThreshold),
        moderateThreshold: Number(created.moderateThreshold),
        updatedBy: created.updatedBy,
        updatedAt: created.updatedAt?.toISOString() ?? null,
      };
    }

    return {
      goodThreshold: 75,
      moderateThreshold: 50,
      updatedBy: 'System Default',
      updatedAt: null,
    };
  } catch (error) {
    console.error('Failed to read thresholds:', error);
    throw new Error('Unable to load performance thresholds.', { cause: error });
  }
}

export function classifyPerformance(
  percentage: number,
  goodThreshold: number,
  moderateThreshold: number,
): { level: PerformanceLevel; gapDetected: boolean; severity: GapSeverity } {
  if (percentage >= goodThreshold) {
    return { level: 'Good', gapDetected: false, severity: 'None' };
  }
  if (percentage >= moderateThreshold) {
    return { level: 'Moderate', gapDetected: false, severity: 'Moderate' };
  }
  return { level: 'Needs Improvement', gapDetected: true, severity: 'Critical' };
}

/**
 * Re-runs individual-student knowledge gap detection across academic_records
 * (optionally scoped to specific studentIds) using configurable thresholds.
 * Preserves existing faculty reviews and student recommendation progress.
 */
export async function runKnowledgeGapAnalysis(targetStudentId?: string): Promise<{
  analyzedRecords: number;
  subjectGaps: number;
  topicGaps: number;
  recommendationsAdded: number;
}> {
  try {
    const thresholds = await getThresholds();

    const records = targetStudentId
      ? await db
          .select()
          .from(academicRecords)
          .where(eq(academicRecords.studentId, targetStudentId))
      : await db.select().from(academicRecords);

    // Clear previous gap rows for scope (recommendations use ON DELETE SET NULL
    // so faculty notes and completed items are preserved safely).
    if (targetStudentId) {
      await db.delete(knowledgeGaps).where(eq(knowledgeGaps.studentId, targetStudentId));
    } else {
      await db.delete(knowledgeGaps);
    }

    let subjectGapsCount = 0;
    let topicGapsCount = 0;
    let recommendationsAdded = 0;

    for (const rec of records) {
      const maxMarks = rec.maxMarks > 0 ? rec.maxMarks : 100;
      const pct = Number(((rec.totalMarks / maxMarks) * 100).toFixed(2));
      const { level, gapDetected, severity } = classifyPerformance(
        pct,
        thresholds.goodThreshold,
        thresholds.moderateThreshold,
      );

      const [insertedGap] = await db
        .insert(knowledgeGaps)
        .values({
          studentId: rec.studentId,
          recordId: rec.id,
          subjectName: rec.subjectName,
          topicName: null,
          detectionScope: 'subject',
          totalMarks: rec.totalMarks,
          maxMarks,
          percentage: pct,
          performanceLevel: level,
          gapDetected,
          severity,
          academicYear: rec.academicYear,
          semester: rec.semester,
        })
        .returning();

      if (gapDetected) {
        subjectGapsCount += 1;
        // Generate personalized subject-level recovery activities if not already present.
        const existingRecs = await db
          .select()
          .from(learningRecommendations)
          .where(
            and(
              eq(learningRecommendations.studentId, rec.studentId),
              eq(learningRecommendations.subjectName, rec.subjectName),
              isNull(learningRecommendations.topicName),
            ),
          );

        if (existingRecs.length === 0) {
          const templates = getRecommendationsForGap(rec.subjectName, null);
          for (const tpl of templates) {
            await db.insert(learningRecommendations).values({
              studentId: rec.studentId,
              gapId: insertedGap.id,
              subjectName: rec.subjectName,
              topicName: null,
              activityTitle: tpl.activityTitle,
              description: tpl.description,
              resourceType: tpl.resourceType,
              status: 'Pending',
              isAutoGenerated: true,
            });
            recommendationsAdded += 1;
          }
        } else {
          // Re-link existing recommendations to the refreshed gap row.
          await db
            .update(learningRecommendations)
            .set({ gapId: insertedGap.id })
            .where(
              and(
                eq(learningRecommendations.studentId, rec.studentId),
                eq(learningRecommendations.subjectName, rec.subjectName),
                isNull(learningRecommendations.topicName),
              ),
            );
        }
      }

      // Honest topic-level detection: ONLY execute when real topicScores exist!
      if (Array.isArray(rec.topicScores) && rec.topicScores.length > 0) {
        for (const t of rec.topicScores) {
          if (!t || !t.topic || typeof t.score !== 'number') continue;
          const tMax = typeof t.maxScore === 'number' && t.maxScore > 0 ? t.maxScore : 100;
          const tPct = Number(((t.score / tMax) * 100).toFixed(2));
          const tResult = classifyPerformance(
            tPct,
            thresholds.goodThreshold,
            thresholds.moderateThreshold,
          );

          const [topicGapRow] = await db
            .insert(knowledgeGaps)
            .values({
              studentId: rec.studentId,
              recordId: rec.id,
              subjectName: rec.subjectName,
              topicName: t.topic.trim(),
              detectionScope: 'topic',
              totalMarks: t.score,
              maxMarks: tMax,
              percentage: tPct,
              performanceLevel: tResult.level,
              gapDetected: tResult.gapDetected,
              severity: tResult.severity,
              academicYear: rec.academicYear,
              semester: rec.semester,
            })
            .returning();

          if (tResult.gapDetected) {
            topicGapsCount += 1;
            const existingTopicRecs = await db
              .select()
              .from(learningRecommendations)
              .where(
                and(
                  eq(learningRecommendations.studentId, rec.studentId),
                  eq(learningRecommendations.subjectName, rec.subjectName),
                  eq(learningRecommendations.topicName, t.topic.trim()),
                ),
              );

            if (existingTopicRecs.length === 0) {
              const templates = getRecommendationsForGap(rec.subjectName, t.topic.trim());
              for (const tpl of templates) {
                await db.insert(learningRecommendations).values({
                  studentId: rec.studentId,
                  gapId: topicGapRow.id,
                  subjectName: rec.subjectName,
                  topicName: t.topic.trim(),
                  activityTitle: tpl.activityTitle,
                  description: tpl.description,
                  resourceType: tpl.resourceType,
                  status: 'Pending',
                  isAutoGenerated: true,
                });
                recommendationsAdded += 1;
              }
            }
          }
        }
      }
    }

    return {
      analyzedRecords: records.length,
      subjectGaps: subjectGapsCount,
      topicGaps: topicGapsCount,
      recommendationsAdded,
    };
  } catch (error) {
    console.error('Knowledge gap analysis failed:', error);
    throw new Error('Failed to run knowledge gap analysis.', { cause: error });
  }
}

export async function getDashboardAnalytics(filters?: {
  department?: string;
  semester?: string;
  academicYear?: string;
}): Promise<DashboardAnalytics> {
  try {
    const thresholds = await getThresholds();

    const [
      allStudents,
      allFaculty,
      allSubjects,
      allRecords,
      allGaps,
      allRecommendations,
      recentUploadsRows,
    ] = await Promise.all([
      db.select().from(students).orderBy(asc(students.studentId)),
      db.select().from(faculty),
      db.select().from(subjects).orderBy(asc(subjects.subjectName)),
      db.select().from(academicRecords),
      db.select().from(knowledgeGaps),
      db.select().from(learningRecommendations),
      db.select().from(uploadHistory).orderBy(desc(uploadHistory.createdAt)).limit(8),
    ]);

    const deptFilter = filters?.department?.trim();
    const semFilter = filters?.semester?.trim();
    const yearFilter = filters?.academicYear?.trim();

    const filteredRecords = allRecords.filter((r) => {
      if (deptFilter && r.department !== deptFilter) return false;
      if (semFilter && r.semester !== semFilter) return false;
      if (yearFilter && r.academicYear !== yearFilter) return false;
      return true;
    });

    const filteredStudents = allStudents.filter((s) => {
      if (deptFilter && s.department !== deptFilter) return false;
      return true;
    });

    const studentMap = new Map(allStudents.map((s) => [s.studentId, s]));

    let good = 0;
    let moderate = 0;
    let needsImprovement = 0;
    let sumPercentages = 0;
    let topicDataAvailable = false;

    const subjectBuckets = new Map<
      string,
      {
        percentages: number[];
        goodCount: number;
        moderateCount: number;
        needsImprovementCount: number;
      }
    >();

    const deptBuckets = new Map<
      string,
      {
        percentages: number[];
        studentIds: Set<string>;
        studentsWithGaps: Set<string>;
      }
    >();

    const studentBuckets = new Map<
      string,
      {
        percentages: number[];
        subjects: { name: string; pct: number; level: PerformanceLevel }[];
        hasTopics: boolean;
      }
    >();

    const semesterBuckets = new Map<string, number[]>();

    for (const r of filteredRecords) {
      const maxMarks = r.maxMarks > 0 ? r.maxMarks : 100;
      const pct = Number(((r.totalMarks / maxMarks) * 100).toFixed(2));
      const { level, gapDetected } = classifyPerformance(
        pct,
        thresholds.goodThreshold,
        thresholds.moderateThreshold,
      );

      if (Array.isArray(r.topicScores) && r.topicScores.length > 0) {
        topicDataAvailable = true;
      }

      sumPercentages += pct;
      if (level === 'Good') good += 1;
      else if (level === 'Moderate') moderate += 1;
      else needsImprovement += 1;

      const sb = subjectBuckets.get(r.subjectName) ?? {
        percentages: [],
        goodCount: 0,
        moderateCount: 0,
        needsImprovementCount: 0,
      };
      sb.percentages.push(pct);
      if (level === 'Good') sb.goodCount += 1;
      else if (level === 'Moderate') sb.moderateCount += 1;
      else sb.needsImprovementCount += 1;
      subjectBuckets.set(r.subjectName, sb);

      const dbBucket = deptBuckets.get(r.department) ?? {
        percentages: [],
        studentIds: new Set<string>(),
        studentsWithGaps: new Set<string>(),
      };
      dbBucket.percentages.push(pct);
      dbBucket.studentIds.add(r.studentId);
      if (gapDetected) dbBucket.studentsWithGaps.add(r.studentId);
      deptBuckets.set(r.department, dbBucket);

      const stBucket = studentBuckets.get(r.studentId) ?? {
        percentages: [],
        subjects: [],
        hasTopics: false,
      };
      stBucket.percentages.push(pct);
      stBucket.subjects.push({ name: r.subjectName, pct, level });
      if (Array.isArray(r.topicScores) && r.topicScores.length > 0) {
        stBucket.hasTopics = true;
      }
      studentBuckets.set(r.studentId, stBucket);

      const semKey = `${r.academicYear} · ${r.semester}`;
      const semArr = semesterBuckets.get(semKey) ?? [];
      semArr.push(pct);
      semesterBuckets.set(semKey, semArr);
    }

    const subjectStats: SubjectStat[] = Array.from(subjectBuckets.entries())
      .map(([subjectName, b]) => {
        const count = b.percentages.length;
        const avg = count ? b.percentages.reduce((a, c) => a + c, 0) / count : 0;
        const passCount = b.goodCount + b.moderateCount;
        return {
          subjectName,
          recordCount: count,
          average: Number(avg.toFixed(1)),
          highest: Number(Math.max(...b.percentages).toFixed(1)),
          lowest: Number(Math.min(...b.percentages).toFixed(1)),
          goodCount: b.goodCount,
          moderateCount: b.moderateCount,
          needsImprovementCount: b.needsImprovementCount,
          passRate: count ? Number(((passCount / count) * 100).toFixed(1)) : 0,
        };
      })
      .sort((a, b) => a.average - b.average);

    const departmentStats: DepartmentStat[] = Array.from(deptBuckets.entries())
      .map(([department, b]) => {
        const count = b.percentages.length;
        const avg = count ? b.percentages.reduce((a, c) => a + c, 0) / count : 0;
        return {
          department,
          studentCount: b.studentIds.size,
          recordCount: count,
          average: Number(avg.toFixed(1)),
          highest: Number(Math.max(...b.percentages).toFixed(1)),
          lowest: Number(Math.min(...b.percentages).toFixed(1)),
          studentsWithGaps: b.studentsWithGaps.size,
        };
      })
      .sort((a, b) => b.average - a.average);

    const studentsNeedingIds = new Set<string>();
    const studentSummaries: StudentPerformanceSummary[] = filteredStudents.map((s) => {
      const b = studentBuckets.get(s.studentId);
      const count = b?.percentages.length ?? 0;
      const avg = count && b ? b.percentages.reduce((a, c) => a + c, 0) / count : 0;
      const highest = count && b ? Math.max(...b.percentages) : 0;
      const lowest = count && b ? Math.min(...b.percentages) : 0;
      const weakSubjects = b
        ? Array.from(
            new Set(b.subjects.filter((sub) => sub.level === 'Needs Improvement').map((x) => x.name)),
          )
        : [];
      const strongSubjects = b
        ? Array.from(new Set(b.subjects.filter((sub) => sub.level === 'Good').map((x) => x.name)))
        : [];
      if (weakSubjects.length > 0) studentsNeedingIds.add(s.studentId);

      const overallLevel: PerformanceLevel =
        count === 0
          ? 'Moderate'
          : classifyPerformance(avg, thresholds.goodThreshold, thresholds.moderateThreshold).level;

      return {
        studentId: s.studentId,
        studentName: s.studentName,
        department: s.department,
        academicYear: s.academicYear,
        semester: s.semester,
        recordCount: count,
        average: Number(avg.toFixed(1)),
        highest: Number(highest.toFixed(1)),
        lowest: Number(lowest.toFixed(1)),
        overallLevel,
        weakSubjects,
        strongSubjects,
        gapCount: weakSubjects.length,
        topicLevelAvailable: b?.hasTopics ?? false,
        isDemoData: s.isDemoData,
      };
    });

    const semesterTrends = Array.from(semesterBuckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, arr]) => ({
        label,
        average: Number((arr.reduce((sum, x) => sum + x, 0) / arr.length).toFixed(1)),
        recordCount: arr.length,
      }));

    const relevantRecIds = new Set(
      filteredStudents.map((s) => s.studentId),
    );
    const scopedRecs = allRecommendations.filter((r) => relevantRecIds.has(r.studentId));
    const completedRecs = scopedRecs.filter((r) => r.status === 'Completed').length;
    const recoveryCompletionRate =
      scopedRecs.length > 0 ? Number(((completedRecs / scopedRecs.length) * 100).toFixed(1)) : 0;

    const scopedGaps = allGaps.filter(
      (g) => g.gapDetected && g.detectionScope === 'subject' && relevantRecIds.has(g.studentId),
    );

    const hasDemoData =
      allStudents.some((s) => s.isDemoData) || filteredRecords.some((r) => r.isDemoData);

    void studentMap;

    return {
      thresholds,
      kpis: {
        totalStudents: filteredStudents.length,
        totalFaculty: allFaculty.length,
        totalSubjects: allSubjects.length,
        totalRecords: filteredRecords.length,
        studentsNeedingImprovement: studentsNeedingIds.size,
        overallAverage:
          filteredRecords.length > 0
            ? Number((sumPercentages / filteredRecords.length).toFixed(1))
            : 0,
        totalGapsDetected: scopedGaps.length,
        recoveryCompletionRate,
      },
      distribution: {
        good,
        moderate,
        needsImprovement,
      },
      subjectStats,
      departmentStats,
      studentSummaries,
      semesterTrends,
      recentUploads: recentUploadsRows.map((u) => ({
        id: u.id,
        fileName: u.fileName,
        uploadedBy: u.uploadedBy,
        totalRows: u.totalRows,
        insertedRows: u.insertedRows,
        duplicateRows: u.duplicateRows,
        invalidRows: u.invalidRows,
        status: u.status,
        errorSummary: u.errorSummary ?? null,
        createdAt: u.createdAt.toISOString(),
      })),
      hasDemoData,
      topicDataAvailable,
    };
  } catch (error) {
    console.error('Failed to compute dashboard analytics:', error);
    throw new Error('Unable to compute academic analytics.', { cause: error });
  }
}

export async function getStudentPortalData(studentId: string): Promise<StudentPortalData | null> {
  try {
    const [student] = await db
      .select()
      .from(students)
      .where(eq(students.studentId, studentId))
      .limit(1);

    if (!student) return null;

    const thresholds = await getThresholds();

    const [records, gaps, recommendations] = await Promise.all([
      db
        .select()
        .from(academicRecords)
        .where(eq(academicRecords.studentId, studentId))
        .orderBy(asc(academicRecords.academicYear), asc(academicRecords.semester), asc(academicRecords.subjectName)),
      db
        .select()
        .from(knowledgeGaps)
        .where(eq(knowledgeGaps.studentId, studentId))
        .orderBy(asc(knowledgeGaps.percentage)),
      db
        .select()
        .from(learningRecommendations)
        .where(eq(learningRecommendations.studentId, studentId))
        .orderBy(desc(learningRecommendations.createdAt)),
    ]);

    const enrichedRecords = records.map((r) => {
      const maxMarks = r.maxMarks > 0 ? r.maxMarks : 100;
      const pct = Number(((r.totalMarks / maxMarks) * 100).toFixed(1));
      const { level } = classifyPerformance(
        pct,
        thresholds.goodThreshold,
        thresholds.moderateThreshold,
      );
      return {
        id: r.id,
        studentId: r.studentId,
        studentName: student.studentName,
        subjectId: r.subjectId,
        subjectName: r.subjectName,
        department: r.department,
        academicYear: r.academicYear,
        semester: r.semester,
        internalMarks: r.internalMarks,
        semesterMarks: r.semesterMarks,
        totalMarks: r.totalMarks,
        maxMarks,
        percentage: pct,
        performanceLevel: level,
        topicScores: r.topicScores ?? null,
        isDemoData: r.isDemoData,
        recordedAt: r.recordedAt.toISOString(),
      };
    });

    const overallAverage =
      enrichedRecords.length > 0
        ? Number(
            (
              enrichedRecords.reduce((sum, r) => sum + r.percentage, 0) / enrichedRecords.length
            ).toFixed(1),
          )
        : 0;

    const overallLevel =
      enrichedRecords.length === 0
        ? 'Moderate'
        : classifyPerformance(
            overallAverage,
            thresholds.goodThreshold,
            thresholds.moderateThreshold,
          ).level;

    const subjectGaps = gaps.filter((g) => g.detectionScope === 'subject');
    const topicGaps = gaps.filter((g) => g.detectionScope === 'topic' && g.gapDetected);
    const weakSubjects = Array.from(
      new Set(subjectGaps.filter((g) => g.gapDetected).map((g) => g.subjectName)),
    );

    const semMap = new Map<string, number[]>();
    for (const r of enrichedRecords) {
      const label = `${r.academicYear} · ${r.semester}`;
      const list = semMap.get(label) ?? [];
      list.push(r.percentage);
      semMap.set(label, list);
    }
    const semesterTrends = Array.from(semMap.entries()).map(([label, vals]) => ({
      label,
      average: Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)),
    }));

    return {
      student: {
        id: student.id,
        studentId: student.studentId,
        studentName: student.studentName,
        department: student.department,
        academicYear: student.academicYear,
        semester: student.semester,
        email: student.email,
        isDemoData: student.isDemoData,
        createdAt: student.createdAt.toISOString(),
      },
      thresholds,
      overallAverage,
      overallLevel,
      records: enrichedRecords,
      gaps: subjectGaps.map((g) => ({
        id: g.id,
        studentId: g.studentId,
        studentName: student.studentName,
        department: student.department,
        subjectName: g.subjectName,
        topicName: g.topicName,
        detectionScope: g.detectionScope,
        totalMarks: g.totalMarks,
        maxMarks: g.maxMarks,
        percentage: g.percentage,
        performanceLevel: g.performanceLevel,
        gapDetected: g.gapDetected,
        severity: g.severity,
        academicYear: g.academicYear,
        semester: g.semester,
        analyzedAt: g.analyzedAt.toISOString(),
      })),
      weakSubjects,
      topicGaps: topicGaps.map((g) => ({
        id: g.id,
        studentId: g.studentId,
        studentName: student.studentName,
        department: student.department,
        subjectName: g.subjectName,
        topicName: g.topicName,
        detectionScope: g.detectionScope,
        totalMarks: g.totalMarks,
        maxMarks: g.maxMarks,
        percentage: g.percentage,
        performanceLevel: g.performanceLevel,
        gapDetected: g.gapDetected,
        severity: g.severity,
        academicYear: g.academicYear,
        semester: g.semester,
        analyzedAt: g.analyzedAt.toISOString(),
      })),
      topicLevelAvailable: enrichedRecords.some(
        (r) => Array.isArray(r.topicScores) && r.topicScores.length > 0,
      ),
      recommendations: recommendations.map((rec) => ({
        id: rec.id,
        studentId: rec.studentId,
        studentName: student.studentName,
        gapId: rec.gapId,
        subjectName: rec.subjectName,
        topicName: rec.topicName,
        activityTitle: rec.activityTitle,
        description: rec.description,
        resourceType: rec.resourceType,
        status: rec.status,
        reviewedByFaculty: rec.reviewedByFaculty,
        facultyNotes: rec.facultyNotes,
        isAutoGenerated: rec.isAutoGenerated,
        createdAt: rec.createdAt.toISOString(),
        updatedAt: rec.updatedAt.toISOString(),
      })),
      semesterTrends,
    };
  } catch (error) {
    console.error('Failed to load student portal data:', error);
    throw new Error('Unable to load student academic record.', { cause: error });
  }
}
