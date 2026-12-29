import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Loader2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { SubjectBarChart, TrendLineChart } from './charts/AnalyticsCharts.tsx';
import { ReportsView } from './ReportsView.tsx';
import type {
  RecommendationStatus,
  StudentPortalData,
} from '../types/academic.ts';

interface StudentDashboardViewProps {
  activeTab: string;
}

export function StudentDashboardView({ activeTab }: StudentDashboardViewProps) {
  const [data, setData] = useState<StudentPortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStudentData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<StudentPortalData>('/api/student/me');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your academic profile.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStudentData();
  }, []);

  const updateActivityStatus = async (id: number, status: RecommendationStatus) => {
    if (!data) return;
    try {
      await apiFetch(`/api/recommendations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setData({
        ...data,
        recommendations: data.recommendations.map((r) => (r.id === id ? { ...r, status } : r)),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update activity status.');
    }
  };

  if (activeTab === 'reports') {
    return <ReportsView role="student" ownStudentId={data?.student.studentId ?? null} />;
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-600">
        <Loader2 className="h-5 w-5 animate-spin text-teal-600" />
        Loading your academic profile...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        <p className="font-semibold">Student Record Unavailable</p>
        <p className="mt-1">{error ?? 'Your account is not yet linked to a Student ID.'}</p>
      </div>
    );
  }

  const completedCount = data.recommendations.filter((r) => r.status === 'Completed').length;

  return (
    <div className="space-y-6">
      {/* Welcome Summary Banner */}
      <div className="rounded-xl bg-navy-900 p-6 text-white">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono text-xs text-teal-300">
              {data.student.studentId} · {data.student.department}
              {data.student.isDemoData ? ' · DEMO DATA' : ''}
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold">
              Welcome, {data.student.studentName}
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              Academic Year {data.student.academicYear} · {data.student.semester}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-6 text-right sm:flex sm:gap-8">
            <div>
              <p className="text-xs text-slate-300">Overall Average</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-white">
                {data.overallAverage}%
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-300">Learning Gaps</p>
              <p
                className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                  data.weakSubjects.length > 0 ? 'text-red-300' : 'text-teal-300'
                }`}
              >
                {data.weakSubjects.length}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Overview / Analysis Tab */}
      {(activeTab === 'overview' || activeTab === 'gaps') && (
        <>
          {/* Detected Learning Gap Summary */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
              <div className="mb-4">
                <h3 className="font-display text-base font-bold text-navy-900">
                  Your Subject-wise Marks (%)
                </h3>
                <p className="text-xs text-slate-500">
                  Good &ge; {data.thresholds.goodThreshold}% · Moderate{' '}
                  {data.thresholds.moderateThreshold}–{data.thresholds.goodThreshold - 1}% · Needs
                  Improvement &lt; {data.thresholds.moderateThreshold}%
                </p>
              </div>
              <SubjectBarChart
                labels={data.records.map((r) => `${r.subjectName} (${r.semester})`)}
                averages={data.records.map((r) => r.percentage)}
                goodThreshold={data.thresholds.goodThreshold}
                moderateThreshold={data.thresholds.moderateThreshold}
              />
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5">
              <div>
                <h3 className="font-display text-base font-bold text-navy-900">
                  Knowledge Gap Analysis
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  {data.topicLevelAvailable
                    ? 'Includes topic-level analysis where topic scores were uploaded.'
                    : 'Subject-level analysis only (no topic-wise scores uploaded).'}
                </p>

                {data.weakSubjects.length > 0 ? (
                  <div className="mt-5">
                    <p className="text-xs font-medium text-slate-500">Subjects needing improvement</p>
                    <ul className="mt-2 divide-y divide-slate-100 border-t border-slate-100">
                      {data.gaps
                        .filter((g) => g.gapDetected)
                        .map((g) => (
                          <li key={g.id} className="flex items-center justify-between py-2.5">
                            <span className="text-sm font-semibold text-red-700">
                              {g.subjectName}
                            </span>
                            <span className="font-mono text-sm font-semibold tabular-nums text-navy-900">
                              {g.percentage}%
                            </span>
                          </li>
                        ))}
                    </ul>
                  </div>
                ) : (
                  <div className="mt-5 rounded-lg border border-teal-200 bg-teal-50 p-4 text-sm text-teal-800">
                    No subject-level learning gaps detected under the current thresholds. Keep up the
                    strong work.
                  </div>
                )}

                {data.topicGaps.length > 0 && (
                  <div className="mt-4 border-t border-slate-200 pt-4">
                    <p className="text-xs font-medium text-slate-500">Weak Topics Detected</p>
                    <ul className="mt-2 space-y-1.5">
                      {data.topicGaps.map((tg) => (
                        <li
                          key={tg.id}
                          className="flex items-center justify-between text-xs text-slate-700"
                        >
                          <span>
                            {tg.subjectName} · <strong>{tg.topicName}</strong>
                          </span>
                          <span className="font-mono font-semibold text-red-700">
                            {tg.percentage}%
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                Recovery progress: {completedCount} of {data.recommendations.length} completed
              </p>
            </div>
          </div>

          {data.semesterTrends.length > 1 && (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="mb-4 font-display text-base font-bold text-navy-900">
                Your Academic Trend
              </h3>
              <TrendLineChart
                labels={data.semesterTrends.map((t) => t.label)}
                values={data.semesterTrends.map((t) => t.average)}
              />
            </div>
          )}

          {/* Subject-wise Marks Table */}
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h3 className="font-display text-base font-bold text-navy-900">
                Your Subject-wise Academic Records
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Subject</th>
                    <th className="px-5 py-3">Semester</th>
                    <th className="px-5 py-3 text-right">Internal</th>
                    <th className="px-5 py-3 text-right">Semester</th>
                    <th className="px-5 py-3 text-right">Total</th>
                    <th className="px-5 py-3">Evaluation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.records.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-navy-900">{r.subjectName}</td>
                      <td className="px-5 py-3 text-slate-600">
                        {r.academicYear} · {r.semester}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700">
                        {r.internalMarks}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700">
                        {r.semesterMarks}
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-navy-900">
                        {r.totalMarks}/{r.maxMarks} ({r.percentage}%)
                      </td>
                      <td
                        className={`px-5 py-3 text-xs font-semibold ${
                          r.performanceLevel === 'Good'
                            ? 'text-teal-700'
                            : r.performanceLevel === 'Moderate'
                              ? 'text-blue-700'
                              : 'text-red-700'
                        }`}
                      >
                        {r.performanceLevel}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Personalized Learning Recommendations */}
      {(activeTab === 'overview' || activeTab === 'recovery') && (
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h3 className="font-display text-base font-bold text-navy-900">
              Your Recommended Learning Activities
            </h3>
            <p className="text-xs text-slate-500">
              Tailored directly to your detected weak subjects and faculty review feedback.
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {data.recommendations.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-slate-500">
                No remediation activities are currently assigned.
              </p>
            ) : (
              data.recommendations.map((rec) => (
                <div
                  key={rec.id}
                  className="flex flex-wrap items-start justify-between gap-4 px-5 py-4"
                >
                  <div className="max-w-2xl">
                    <div className="flex items-center gap-2">
                      {rec.status === 'Completed' ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-600" />
                      ) : (
                        <Clock className="h-4 w-4 shrink-0 text-amber-600" />
                      )}
                      <p className="text-sm font-semibold text-navy-900">{rec.activityTitle}</p>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {rec.subjectName}
                      {rec.topicName ? ` · Topic: ${rec.topicName}` : ''} · {rec.resourceType}
                    </p>
                    <p className="mt-1 text-sm text-slate-600">{rec.description}</p>
                    {rec.facultyNotes && (
                      <p className="mt-2 text-xs text-navy-800">
                        <strong>Faculty note:</strong> {rec.facultyNotes}
                      </p>
                    )}
                  </div>

                  <select
                    value={rec.status}
                    onChange={(e) =>
                      updateActivityStatus(rec.id, e.target.value as RecommendationStatus)
                    }
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-navy-900"
                  >
                    <option value="Pending">Pending</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
}
