import { useMemo, useState } from 'react';
import {
  Database,
  Eye,
  Loader2,
  Trash2,
} from 'lucide-react';
import {
  DepartmentComparisonChart,
  PerformanceDoughnutChart,
  SubjectBarChart,
  TrendLineChart,
} from './charts/AnalyticsCharts.tsx';
import type { DashboardAnalytics, UserRole } from '../types/academic.ts';

interface OverviewViewProps {
  analytics: DashboardAnalytics | null;
  loading: boolean;
  role: UserRole;
  onRefresh: (filters?: { department?: string; semester?: string }) => Promise<void>;
  onLoadDemo: () => Promise<void>;
  onClearDemo: () => Promise<void>;
  onInspectStudent: (studentId: string) => void;
  onNavigate: (tab: string) => void;
}

export function OverviewView({
  analytics,
  loading,
  role,
  onRefresh,
  onLoadDemo,
  onClearDemo,
  onInspectStudent,
  onNavigate,
}: OverviewViewProps) {
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [semesterFilter, setSemesterFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [actionBusy, setActionBusy] = useState<'load' | 'clear' | null>(null);

  const departments = useMemo(() => {
    if (!analytics) return [];
    const set = new Set(analytics.departmentStats.map((d) => d.department));
    analytics.studentSummaries.forEach((s) => set.add(s.department));
    return Array.from(set).sort();
  }, [analytics]);

  const semesters = useMemo(() => {
    if (!analytics) return [];
    const set = new Set(analytics.studentSummaries.map((s) => s.semester));
    set.add('Sem 2');
    set.add('Sem 3');
    return Array.from(set).sort();
  }, [analytics]);

  const filteredStudents = useMemo(() => {
    if (!analytics) return [];
    const q = searchQuery.trim().toLowerCase();
    return analytics.studentSummaries.filter((s) => {
      if (!q) return true;
      return (
        s.studentId.toLowerCase().includes(q) ||
        s.studentName.toLowerCase().includes(q) ||
        s.department.toLowerCase().includes(q) ||
        s.weakSubjects.some((w) => w.toLowerCase().includes(q))
      );
    });
  }, [analytics, searchQuery]);

  const applyFilters = async (dept: string, sem: string) => {
    setDepartmentFilter(dept);
    setSemesterFilter(sem);
    await onRefresh({
      department: dept || undefined,
      semester: sem || undefined,
    });
  };

  const handleLoadDemo = async () => {
    setActionBusy('load');
    try {
      await onLoadDemo();
    } finally {
      setActionBusy(null);
    }
  };

  const handleClearDemo = async () => {
    setActionBusy('clear');
    try {
      await onClearDemo();
    } finally {
      setActionBusy(null);
    }
  };

  if (loading && !analytics) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white lg:col-span-2" />
          <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
        </div>
      </div>
    );
  }

  if (!analytics) {
    return null;
  }

  const isEmpty = analytics.kpis.totalStudents === 0 && analytics.kpis.totalRecords === 0;

  return (
    <div className="space-y-6">
      {/* Contextual bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-600">
          <span>
            Thresholds: Good &ge;{' '}
            <strong className="font-mono text-navy-900">{analytics.thresholds.goodThreshold}%</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Moderate{' '}
            <strong className="font-mono text-navy-900">
              {analytics.thresholds.moderateThreshold}–{analytics.thresholds.goodThreshold - 1}%
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Needs Improvement &lt;{' '}
            <strong className="font-mono text-red-700">{analytics.thresholds.moderateThreshold}%</strong>
          </span>
          {analytics.hasDemoData && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-amber-700">Includes DEMO DATA</span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isEmpty && (
            <>
              <select
                value={departmentFilter}
                onChange={(e) => applyFilters(e.target.value, semesterFilter)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-teal-600"
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <select
                value={semesterFilter}
                onChange={(e) => applyFilters(departmentFilter, e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-teal-600"
              >
                <option value="">All Semesters</option>
                {semesters.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </>
          )}

          <button
            type="button"
            onClick={handleLoadDemo}
            disabled={actionBusy !== null}
            className="flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-navy-900 transition-colors hover:bg-slate-50 disabled:opacity-60"
          >
            {actionBusy === 'load' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Database className="h-3.5 w-3.5 text-teal-600" />
            )}
            Load Demo Data
          </button>

          {role === 'admin' && analytics.hasDemoData && (
            <button
              type="button"
              onClick={handleClearDemo}
              disabled={actionBusy !== null}
              className="flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-60"
            >
              {actionBusy === 'clear' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              Clear Demo Data
            </button>
          )}
        </div>
      </div>

      {/* Empty state */}
      {isEmpty && (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <h2 className="font-display text-xl font-bold text-navy-900">
            No academic records loaded yet
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600">
            Upload a CSV or Excel marksheet in Student Data Management, or load the labeled sample
            dataset (S001–S005 including Python, DBMS, and Java examples) to demonstrate individual
            knowledge gap detection immediately.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleLoadDemo}
              disabled={actionBusy !== null}
              className="flex items-center gap-2 rounded-lg bg-navy-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-60"
            >
              {actionBusy === 'load' && <Loader2 className="h-4 w-4 animate-spin" />}
              Load Demo Data (S001–S005)
            </button>
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-navy-900 transition-colors hover:bg-slate-50"
            >
              Add Students / Upload CSV
            </button>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Students</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-navy-900">
            {analytics.kpis.totalStudents}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Faculty</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-navy-900">
            {analytics.kpis.totalFaculty}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Subjects</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-navy-900">
            {analytics.kpis.totalSubjects}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Academic Records</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-navy-900">
            {analytics.kpis.totalRecords}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Needing Improvement</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-red-700">
            {analytics.kpis.studentsNeedingImprovement}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Overall Performance</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-teal-700">
            {analytics.kpis.overallAverage}%
          </p>
        </div>
      </div>

      {/* Primary Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-navy-900">
                Subject-wise Average Performance
              </h2>
              <p className="text-xs text-slate-500">
                Teal &ge; {analytics.thresholds.goodThreshold}% · Navy Moderate · Red &lt;{' '}
                {analytics.thresholds.moderateThreshold}%
              </p>
            </div>
          </div>
          <SubjectBarChart
            labels={analytics.subjectStats.map((s) => s.subjectName)}
            averages={analytics.subjectStats.map((s) => s.average)}
            goodThreshold={analytics.thresholds.goodThreshold}
            moderateThreshold={analytics.thresholds.moderateThreshold}
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4">
            <h2 className="font-display text-base font-bold text-navy-900">
              Performance Distribution
            </h2>
            <p className="text-xs text-slate-500">Across {analytics.kpis.totalRecords} records</p>
          </div>
          <PerformanceDoughnutChart
            good={analytics.distribution.good}
            moderate={analytics.distribution.moderate}
            needsImprovement={analytics.distribution.needsImprovement}
          />
        </div>
      </div>

      {/* Secondary Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4">
            <h2 className="font-display text-base font-bold text-navy-900">
              Department-wise Comparison
            </h2>
            <p className="text-xs text-slate-500">Average marks percentage by department</p>
          </div>
          <DepartmentComparisonChart
            labels={analytics.departmentStats.map((d) => d.department)}
            averages={analytics.departmentStats.map((d) => d.average)}
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4">
            <h2 className="font-display text-base font-bold text-navy-900">
              Historical Semester Trend
            </h2>
            <p className="text-xs text-slate-500">Average performance progression across terms</p>
          </div>
          <TrendLineChart
            labels={analytics.semesterTrends.map((t) => t.label)}
            values={analytics.semesterTrends.map((t) => t.average)}
          />
        </div>
      </div>

      {/* Subject Statistics Table */}
      {analytics.subjectStats.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="font-display text-base font-bold text-navy-900">
              Subject-wise Performance Statistics
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">Subject</th>
                  <th className="px-5 py-3 text-right">Records</th>
                  <th className="px-5 py-3 text-right">Average</th>
                  <th className="px-5 py-3 text-right">Highest</th>
                  <th className="px-5 py-3 text-right">Lowest</th>
                  <th className="px-5 py-3 text-right">Good</th>
                  <th className="px-5 py-3 text-right">Moderate</th>
                  <th className="px-5 py-3 text-right">Needs Improvement</th>
                  <th className="px-5 py-3 text-right">Pass Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analytics.subjectStats.map((sub) => (
                  <tr key={sub.subjectName} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium text-navy-900">{sub.subjectName}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-600">
                      {sub.recordCount}
                    </td>
                    <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-navy-900">
                      {sub.average}%
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-teal-700">
                      {sub.highest}%
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-red-700">
                      {sub.lowest}%
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700">
                      {sub.goodCount}
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700">
                      {sub.moderateCount}
                    </td>
                    <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-red-700">
                      {sub.needsImprovementCount}
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700">
                      {sub.passRate}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Student Performance Overview */}
      {analytics.studentSummaries.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="font-display text-base font-bold text-navy-900">
                Student Performance Overview
              </h2>
              <p className="text-xs text-slate-500">
                Individual gap detection computed strictly per Student ID
              </p>
            </div>
            <input
              type="search"
              placeholder="Search ID, name, or weak subject..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-teal-600 sm:w-64"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">Student ID</th>
                  <th className="px-5 py-3">Name</th>
                  <th className="px-5 py-3">Department</th>
                  <th className="px-5 py-3 text-right">Average</th>
                  <th className="px-5 py-3">Detected Gaps</th>
                  <th className="px-5 py-3">Scope</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((st) => (
                  <tr key={st.studentId} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-mono font-semibold text-navy-900">
                      {st.studentId}
                      {st.isDemoData && (
                        <span className="ml-2 font-sans text-[11px] font-medium text-amber-700">
                          DEMO
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 font-medium text-slate-900">{st.studentName}</td>
                    <td className="px-5 py-3 text-slate-600">{st.department}</td>
                    <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-navy-900">
                      {st.recordCount > 0 ? `${st.average}%` : '—'}
                    </td>
                    <td
                      className={`px-5 py-3 text-xs font-semibold ${
                        st.weakSubjects.length > 0 ? 'text-red-700' : 'text-teal-700'
                      }`}
                    >
                      {st.weakSubjects.length > 0 ? st.weakSubjects.join(', ') : 'No gaps detected'}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">
                      {st.topicLevelAvailable ? 'Subject + Topic' : 'Subject only'}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onInspectStudent(st.studentId)}
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-navy-900 hover:bg-slate-100"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Recent Upload History */}
      {analytics.recentUploads.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="font-display text-base font-bold text-navy-900">
              Recent Data Upload History
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">File Name</th>
                  <th className="px-5 py-3">Uploaded By</th>
                  <th className="px-5 py-3 text-right">Total</th>
                  <th className="px-5 py-3 text-right">Inserted</th>
                  <th className="px-5 py-3 text-right">Duplicates</th>
                  <th className="px-5 py-3 text-right">Invalid</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analytics.recentUploads.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium text-navy-900">{u.fileName}</td>
                    <td className="px-5 py-3 text-slate-600">{u.uploadedBy}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums">{u.totalRows}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-teal-700">
                      {u.insertedRows}
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-amber-700">
                      {u.duplicateRows}
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-red-700">
                      {u.invalidRows}
                    </td>
                    <td className="px-5 py-3 text-xs font-medium text-slate-700">{u.status}</td>
                    <td className="px-5 py-3 text-xs text-slate-500">
                      {new Date(u.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
