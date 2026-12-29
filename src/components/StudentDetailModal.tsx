import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { StudentPortalData } from '../types/academic.ts';
import { SubjectBarChart } from './charts/AnalyticsCharts.tsx';

interface StudentDetailModalProps {
  studentId: string | null;
  onClose: () => void;
}

export function StudentDetailModal({ studentId, onClose }: StudentDetailModalProps) {
  const [data, setData] = useState<StudentPortalData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!studentId) return;
    setLoading(true);
    setError(null);
    apiFetch<StudentPortalData>(`/api/students/${encodeURIComponent(studentId)}`)
      .then((res) => setData(res))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load student details.'))
      .finally(() => setLoading(false));
  }, [studentId]);

  if (!studentId) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-navy-900 px-6 py-4 text-white">
          <div>
            <p className="font-mono text-xs text-teal-300">
              {studentId}
              {data?.student.isDemoData ? ' · DEMO DATA' : ''}
            </p>
            <h2 className="font-display text-lg font-bold">
              {data?.student.studentName ?? 'Student Academic Profile'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="flex h-48 items-center justify-center gap-2 text-sm text-slate-600">
              <Loader2 className="h-5 w-5 animate-spin text-teal-600" />
              Loading student performance...
            </div>
          ) : error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error}
            </div>
          ) : data ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4 border-b border-slate-200 pb-5 sm:grid-cols-4">
                <div>
                  <p className="text-xs text-slate-500">Department</p>
                  <p className="mt-1 text-sm font-semibold text-navy-900">{data.student.department}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Academic Year</p>
                  <p className="mt-1 text-sm font-semibold text-navy-900">
                    {data.student.academicYear} · {data.student.semester}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Overall Average</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-navy-900">
                    {data.overallAverage}%
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Detected Learning Gaps</p>
                  <p
                    className={`mt-1 text-sm font-semibold ${
                      data.weakSubjects.length > 0 ? 'text-red-700' : 'text-teal-700'
                    }`}
                  >
                    {data.weakSubjects.length > 0 ? data.weakSubjects.join(', ') : 'None'}
                  </p>
                </div>
              </div>

              <div>
                <h3 className="mb-3 font-display text-sm font-semibold text-navy-900">
                  Subject-wise Performance (%)
                </h3>
                <SubjectBarChart
                  labels={data.records.map((r) => `${r.subjectName} (${r.semester})`)}
                  averages={data.records.map((r) => r.percentage)}
                  goodThreshold={data.thresholds.goodThreshold}
                  moderateThreshold={data.thresholds.moderateThreshold}
                  height={220}
                />
              </div>

              <div>
                <h3 className="mb-3 font-display text-sm font-semibold text-navy-900">
                  Individual Subject Marks
                </h3>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5">Subject</th>
                        <th className="px-4 py-2.5">Semester</th>
                        <th className="px-4 py-2.5 text-right">Internal</th>
                        <th className="px-4 py-2.5 text-right">Semester</th>
                        <th className="px-4 py-2.5 text-right">Total</th>
                        <th className="px-4 py-2.5">Evaluation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.records.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-medium text-slate-900">{r.subjectName}</td>
                          <td className="px-4 py-2.5 text-slate-600">{r.semester}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            {r.internalMarks}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            {r.semesterMarks}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-navy-900">
                            {r.totalMarks}/{r.maxMarks} ({r.percentage}%)
                          </td>
                          <td
                            className={`px-4 py-2.5 text-xs font-semibold ${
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

              {data.recommendations.length > 0 && (
                <div>
                  <h3 className="mb-3 font-display text-sm font-semibold text-navy-900">
                    Personalized Recovery Plan ({data.recommendations.length})
                  </h3>
                  <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                    {data.recommendations.map((rec) => (
                      <div key={rec.id} className="flex items-start justify-between gap-4 px-4 py-3">
                        <div>
                          <p className="text-sm font-medium text-slate-900">{rec.activityTitle}</p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {rec.subjectName}
                            {rec.topicName ? ` · Topic: ${rec.topicName}` : ''} · {rec.resourceType}
                          </p>
                          <p className="mt-1 text-xs text-slate-600">{rec.description}</p>
                        </div>
                        <span
                          className={`shrink-0 text-xs font-semibold ${
                            rec.status === 'Completed'
                              ? 'text-teal-700'
                              : rec.status === 'In Progress'
                                ? 'text-blue-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {rec.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
