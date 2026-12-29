import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type {
  KnowledgeGapItem,
  RecommendationItem,
  RecommendationStatus,
  ResourceType,
  ThresholdSettings,
  UserRole,
} from '../types/academic.ts';

interface GapRecoveryViewProps {
  role: UserRole;
  thresholds: ThresholdSettings | null;
  onDataChanged: () => Promise<void>;
}

export function GapRecoveryView({
  role,
  thresholds,
  onDataChanged,
}: GapRecoveryViewProps) {
  const [gaps, setGaps] = useState<KnowledgeGapItem[]>([]);
  const [recommendations, setRecommendations] = useState<RecommendationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [onlyGaps, setOnlyGaps] = useState(true);
  const [scopeFilter, setScopeFilter] = useState<'all' | 'subject' | 'topic'>('all');
  const [studentFilter, setStudentFilter] = useState('');
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  // Threshold config (Admin)
  const [goodThreshold, setGoodThreshold] = useState(thresholds?.goodThreshold ?? 75);
  const [moderateThreshold, setModerateThreshold] = useState(thresholds?.moderateThreshold ?? 50);

  // Add custom recommendation form (Faculty/Admin)
  const [recStudentId, setRecStudentId] = useState('');
  const [recSubject, setRecSubject] = useState('');
  const [recTitle, setRecTitle] = useState('');
  const [recDesc, setRecDesc] = useState('');
  const [recType, setRecType] = useState<ResourceType>('Revision');

  const fetchData = async () => {
    setLoading(true);
    try {
      const [gRes, rRes] = await Promise.all([
        apiFetch<{ gaps: KnowledgeGapItem[] }>(
          `/api/gaps?onlyGaps=${onlyGaps}&scope=${scopeFilter}`,
        ),
        apiFetch<{ recommendations: RecommendationItem[] }>('/api/recommendations'),
      ]);
      setGaps(gRes.gaps);
      setRecommendations(rRes.recommendations);
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load gap data.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (thresholds) {
      setGoodThreshold(thresholds.goodThreshold);
      setModerateThreshold(thresholds.moderateThreshold);
    }
  }, [thresholds]);

  useEffect(() => {
    fetchData();
  }, [onlyGaps, scopeFilter]);

  const handleSaveThresholds = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setAnalyzing(true);
    try {
      const res = await apiFetch<{
        analysis: { analyzedRecords: number; subjectGaps: number; topicGaps: number };
      }>('/api/settings/thresholds', {
        method: 'PUT',
        body: JSON.stringify({
          goodThreshold: Number(goodThreshold),
          moderateThreshold: Number(moderateThreshold),
        }),
      });
      setMessage({
        type: 'ok',
        text: `Thresholds updated. Re-analyzed ${res.analysis.analyzedRecords} records (${res.analysis.subjectGaps} subject gaps, ${res.analysis.topicGaps} topic gaps).`,
      });
      await fetchData();
      await onDataChanged();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save thresholds.' });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleReanalyze = async () => {
    setAnalyzing(true);
    setMessage(null);
    try {
      const res = await apiFetch<{
        analyzedRecords: number;
        subjectGaps: number;
        topicGaps: number;
        recommendationsAdded: number;
      }>('/api/gaps/analyze', { method: 'POST' });
      setMessage({
        type: 'ok',
        text: `Analyzed ${res.analyzedRecords} records: ${res.subjectGaps} subject-level gaps, ${res.topicGaps} topic-level gaps, ${res.recommendationsAdded} new activities generated.`,
      });
      await fetchData();
      await onDataChanged();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Analysis failed.' });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleUpdateRecStatus = async (id: number, status: RecommendationStatus) => {
    try {
      await apiFetch(`/api/recommendations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setRecommendations((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
      await onDataChanged();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Update failed.' });
    }
  };

  const handleUpdateRecNotes = async (id: number, facultyNotes: string) => {
    try {
      await apiFetch(`/api/recommendations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ facultyNotes }),
      });
      setMessage({ type: 'ok', text: 'Saved faculty review note.' });
      await fetchData();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save note.' });
    }
  };

  const handleAddRecommendation = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      await apiFetch('/api/recommendations', {
        method: 'POST',
        body: JSON.stringify({
          studentId: recStudentId.trim().toUpperCase(),
          subjectName: recSubject.trim(),
          activityTitle: recTitle.trim(),
          description: recDesc.trim(),
          resourceType: recType,
        }),
      });
      setMessage({ type: 'ok', text: 'Added personalized recommendation.' });
      setRecTitle('');
      setRecDesc('');
      await fetchData();
      await onDataChanged();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to add activity.' });
    }
  };

  const visibleGaps = gaps.filter((g) => {
    if (!studentFilter.trim()) return true;
    const q = studentFilter.trim().toLowerCase();
    return (
      g.studentId.toLowerCase().includes(q) ||
      (g.studentName ?? '').toLowerCase().includes(q) ||
      g.subjectName.toLowerCase().includes(q)
    );
  });

  const visibleRecs = recommendations.filter((r) => {
    if (!studentFilter.trim()) return true;
    const q = studentFilter.trim().toLowerCase();
    return (
      r.studentId.toLowerCase().includes(q) ||
      (r.studentName ?? '').toLowerCase().includes(q) ||
      r.subjectName.toLowerCase().includes(q)
    );
  });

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

      {/* Configurable Thresholds (Admin) */}
      {role === 'admin' && (
        <form
          onSubmit={handleSaveThresholds}
          className="rounded-xl border border-slate-200 bg-white p-5"
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-navy-900">
                Evaluation Threshold Configuration
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Adjust classification boundaries used to detect each student’s individual gaps.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Good (&ge; %)
                </label>
                <input
                  type="number"
                  min={10}
                  max={100}
                  value={goodThreshold}
                  onChange={(e) => setGoodThreshold(Number(e.target.value))}
                  className="w-24 rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Moderate (&ge; %)
                </label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={moderateThreshold}
                  onChange={(e) => setModerateThreshold(Number(e.target.value))}
                  className="w-24 rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={analyzing}
                className="rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
              >
                Save &amp; Re-Analyze
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Knowledge Gap Table */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="font-display text-base font-bold text-navy-900">
              Individual Knowledge Gap Detection
            </h2>
            <p className="text-xs text-slate-500">
              Topic-level rows appear strictly when topic-wise assessment scores were supplied.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              placeholder="Filter Student ID or subject..."
              value={studentFilter}
              onChange={(e) => setStudentFilter(e.target.value)}
              className="w-48 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
            />
            <select
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value as 'all' | 'subject' | 'topic')}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
            >
              <option value="all">All Scopes</option>
              <option value="subject">Subject-Level</option>
              <option value="topic">Topic-Level</option>
            </select>
            <label className="flex items-center gap-1.5 px-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={onlyGaps}
                onChange={(e) => setOnlyGaps(e.target.checked)}
                className="rounded border-slate-300 text-teal-600"
              />
              Gaps only
            </label>
            <button
              type="button"
              onClick={handleReanalyze}
              disabled={analyzing}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-navy-900 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${analyzing ? 'animate-spin' : ''}`} />
              Re-Run Detection
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="flex h-40 items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
              Loading analysis...
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">Student ID</th>
                  <th className="px-5 py-3">Name</th>
                  <th className="px-5 py-3">Subject</th>
                  <th className="px-5 py-3">Detection Scope</th>
                  <th className="px-5 py-3">Topic</th>
                  <th className="px-5 py-3 text-right">Score</th>
                  <th className="px-5 py-3">Classification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleGaps.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-500">
                      No matching knowledge gap records found.
                    </td>
                  </tr>
                ) : (
                  visibleGaps.map((g) => (
                    <tr key={g.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-mono font-semibold text-navy-900">
                        {g.studentId}
                      </td>
                      <td className="px-5 py-3 text-slate-900">{g.studentName}</td>
                      <td className="px-5 py-3 font-medium text-navy-900">{g.subjectName}</td>
                      <td className="px-5 py-3 text-xs text-slate-600">
                        {g.detectionScope === 'topic' ? 'Topic-Level' : 'Subject-Level'}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">
                        {g.topicName ?? 'Subject total'}
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-navy-900">
                        {g.percentage}%
                      </td>
                      <td
                        className={`px-5 py-3 text-xs font-semibold ${
                          g.performanceLevel === 'Good'
                            ? 'text-teal-700'
                            : g.performanceLevel === 'Moderate'
                              ? 'text-blue-700'
                              : 'text-red-700'
                        }`}
                      >
                        {g.performanceLevel}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Personalized Learning Recovery Recommendations */}
      <section className="space-y-4">
        <form
          onSubmit={handleAddRecommendation}
          className="rounded-xl border border-slate-200 bg-white p-5"
        >
          <h2 className="font-display text-base font-bold text-navy-900">
            Assign Custom Learning Recovery Activity
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input
              type="text"
              required
              placeholder="Student ID (e.g. S001)"
              value={recStudentId}
              onChange={(e) => setRecStudentId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              placeholder="Subject (e.g. DBMS)"
              value={recSubject}
              onChange={(e) => setRecSubject(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              placeholder="Activity Title"
              value={recTitle}
              onChange={(e) => setRecTitle(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={recType}
              onChange={(e) => setRecType(e.target.value as ResourceType)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="Revision">Revision</option>
              <option value="Practice">Practice</option>
              <option value="Reading">Reading</option>
              <option value="Exercise">Exercise</option>
            </select>
            <input
              type="text"
              required
              placeholder="Detailed recommendation guidance for the student..."
              value={recDesc}
              onChange={(e) => setRecDesc(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2 lg:col-span-3"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Assign Activity
            </button>
          </div>
        </form>

        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="font-display text-base font-bold text-navy-900">
              Personalized Recovery Queue ({visibleRecs.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {visibleRecs.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-slate-500">
                No learning recommendations yet. Run gap detection after uploading marks.
              </p>
            ) : (
              visibleRecs.map((rec) => (
                <div key={rec.id} className="space-y-2.5 px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-navy-900">{rec.activityTitle}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        <span className="font-mono font-medium text-slate-700">{rec.studentId}</span>{' '}
                        · {rec.subjectName}
                        {rec.topicName ? ` · Topic: ${rec.topicName}` : ''} · {rec.resourceType}
                        {rec.reviewedByFaculty ? ` · Reviewed by ${rec.reviewedByFaculty}` : ''}
                      </p>
                      <p className="mt-1 text-xs text-slate-600">{rec.description}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={rec.status}
                        onChange={(e) =>
                          handleUpdateRecStatus(rec.id, e.target.value as RecommendationStatus)
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                      >
                        <option value="Pending">Pending</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Completed">Completed</option>
                      </select>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/recommendations/${rec.id}`, { method: 'DELETE' });
                          await fetchData();
                          await onDataChanged();
                        }}
                        className="rounded-md border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                        title="Remove activity"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      defaultValue={rec.facultyNotes ?? ''}
                      placeholder="Add faculty review note and press Enter..."
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleUpdateRecNotes(rec.id, e.currentTarget.value.trim());
                        }
                      }}
                      className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-teal-600 focus:bg-white"
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
