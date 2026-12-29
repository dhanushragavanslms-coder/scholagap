import { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  downloadReportCsv,
  downloadReportPdf,
  type GeneratedReportPayload,
} from '../lib/report-export.ts';
import type { ReportHistoryItem, StudentRecord, UserRole } from '../types/academic.ts';

interface ReportsViewProps {
  role: UserRole;
  ownStudentId?: string | null;
}

type ReportType =
  | 'individual_student'
  | 'subject_wise'
  | 'knowledge_gap'
  | 'learning_recovery'
  | 'overall_analytics';

const ALL_REPORT_TYPES: {
  id: ReportType;
  title: string;
  description: string;
  needsStudent: boolean;
  studentAllowed: boolean;
}[] = [
  {
    id: 'individual_student',
    title: 'Individual Student Performance Report',
    description: 'Complete subject marks, internal/semester breakdown, percentages, and evaluations.',
    needsStudent: true,
    studentAllowed: true,
  },
  {
    id: 'subject_wise',
    title: 'Subject-wise Performance Report',
    description: 'Averages, highest/lowest scores, grade buckets, and pass rates per subject.',
    needsStudent: false,
    studentAllowed: false,
  },
  {
    id: 'knowledge_gap',
    title: 'Knowledge Gap Report',
    description: 'All detected subject-level and topic-level learning gaps with severity ratings.',
    needsStudent: false,
    studentAllowed: true,
  },
  {
    id: 'learning_recovery',
    title: 'Personalized Learning Recovery Report',
    description: 'Targeted revision activities, completion status, and faculty review tracking.',
    needsStudent: false,
    studentAllowed: true,
  },
  {
    id: 'overall_analytics',
    title: 'Overall Academic Analytics Report',
    description: 'Comprehensive cohort summary across all students, averages, and weak subjects.',
    needsStudent: false,
    studentAllowed: false,
  },
];

export function ReportsView({ role, ownStudentId }: ReportsViewProps) {
  const [history, setHistory] = useState<ReportHistoryItem[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState(ownStudentId ?? '');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const loadData = async () => {
    try {
      const histRes = await apiFetch<{ reports: ReportHistoryItem[] }>('/api/reports');
      setHistory(histRes.reports);
      if (role !== 'student') {
        const stRes = await apiFetch<{ students: StudentRecord[] }>('/api/students');
        setStudents(stRes.students);
        if (!selectedStudentId && stRes.students.length > 0) {
          setSelectedStudentId(stRes.students[0].studentId);
        }
      }
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Unable to load reports.' });
    }
  };

  useEffect(() => {
    loadData();
  }, [role]);

  const handleGenerate = async (reportType: ReportType, format: 'PDF' | 'CSV') => {
    const key = `${reportType}_${format}`;
    setBusyKey(key);
    setMessage(null);
    try {
      const res = await apiFetch<{
        report: ReportHistoryItem;
        payload: GeneratedReportPayload;
      }>('/api/reports/generate', {
        method: 'POST',
        body: JSON.stringify({
          reportType,
          format,
          studentId:
            role === 'student'
              ? ownStudentId ?? undefined
              : reportType === 'individual_student'
                ? selectedStudentId || undefined
                : undefined,
        }),
      });

      const slug = `${reportType}_${new Date().toISOString().slice(0, 10)}`;
      if (format === 'PDF') {
        downloadReportPdf(res.payload, slug);
      } else {
        downloadReportCsv(res.payload, slug);
      }

      setMessage({
        type: 'ok',
        text: `Generated ${format} report (${res.report.rowCount} rows) and downloaded.`,
      });
      await loadData();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Export failed.' });
    } finally {
      setBusyKey(null);
    }
  };

  const availableReports = ALL_REPORT_TYPES.filter(
    (r) => role !== 'student' || r.studentAllowed,
  );

  return (
    <div className="space-y-6">
      {message && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            message.type === 'ok'
              ? 'border-teal-200 bg-teal-50 text-teal-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {message.text}
        </div>
      )}

      {role !== 'student' && students.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div>
            <p className="text-sm font-semibold text-navy-900">Target Student for Individual Report</p>
            <p className="text-xs text-slate-500">Applies to Individual Student Performance exports</p>
          </div>
          <select
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-navy-900"
          >
            {students.map((s) => (
              <option key={s.studentId} value={s.studentId}>
                {s.studentId} — {s.studentName}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {availableReports.map((rep) => (
          <div
            key={rep.id}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
          >
            <div>
              <h2 className="font-display text-base font-bold text-navy-900">{rep.title}</h2>
              <p className="mt-1.5 text-sm text-slate-600">{rep.description}</p>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => handleGenerate(rep.id, 'PDF')}
                disabled={busyKey !== null}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
              >
                {busyKey === `${rep.id}_PDF` ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileText className="h-3.5 w-3.5" />
                )}
                Export PDF
              </button>
              <button
                type="button"
                onClick={() => handleGenerate(rep.id, 'CSV')}
                disabled={busyKey !== null}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50 disabled:opacity-60"
              >
                {busyKey === `${rep.id}_CSV` ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileSpreadsheet className="h-3.5 w-3.5 text-teal-600" />
                )}
                Export CSV
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Report History */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="font-display text-base font-bold text-navy-900">Generated Report Log</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
              <tr>
                <th className="px-5 py-3">Report Title</th>
                <th className="px-5 py-3">Format</th>
                <th className="px-5 py-3 text-right">Rows</th>
                <th className="px-5 py-3">Generated By</th>
                <th className="px-5 py-3">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-500">
                    No reports generated yet. Select a report format above to export.
                  </td>
                </tr>
              ) : (
                history.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium text-navy-900">{item.title}</td>
                    <td className="px-5 py-3 font-mono text-xs font-semibold text-teal-700">
                      {item.format}
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700">
                      {item.rowCount}
                    </td>
                    <td className="px-5 py-3 text-slate-600">{item.generatedBy}</td>
                    <td className="px-5 py-3 text-xs text-slate-500">
                      {new Date(item.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
