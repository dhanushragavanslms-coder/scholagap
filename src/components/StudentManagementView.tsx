import { useEffect, useState, type FormEvent } from 'react';
import {
  Download,
  Eye,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch, getMemorySessionToken } from '../lib/api.ts';
import { auth } from '../lib/firebase.ts';
import type {
  AcademicRecordItem,
  FacultyMember,
  StudentRecord,
  SubjectItem,
  UploadHistoryItem,
  UserRole,
} from '../types/academic.ts';

interface StudentManagementViewProps {
  role: UserRole;
  onDataChanged: () => Promise<void>;
  onInspectStudent: (studentId: string) => void;
}

export function StudentManagementView({
  role,
  onDataChanged,
  onInspectStudent,
}: StudentManagementViewProps) {
  const [subTab, setSubTab] = useState<'students' | 'records' | 'upload' | 'directory'>('students');
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [records, setRecords] = useState<AcademicRecordItem[]>([]);
  const [facultyList, setFacultyList] = useState<FacultyMember[]>([]);
  const [subjectsList, setSubjectsList] = useState<SubjectItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  // Add/Edit Student form
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [sId, setSId] = useState('');
  const [sName, setSName] = useState('');
  const [sDept, setSDept] = useState('Computer Science');
  const [sYear, setSYear] = useState('2025-26');
  const [sSem, setSSem] = useState('Sem 3');
  const [sEmail, setSEmail] = useState('');

  // Issue login credentials modal state
  const [credTarget, setCredTarget] = useState<{
    role: 'student' | 'faculty';
    id: string;
    name: string;
    email: string;
    department: string;
  } | null>(null);
  const [credUsername, setCredUsername] = useState('');
  const [credPassword, setCredPassword] = useState('');

  // Add Academic Record form
  const [rStudentId, setRStudentId] = useState('');
  const [rSubject, setRSubject] = useState('Python');
  const [rDept, setRDept] = useState('Computer Science');
  const [rYear, setRYear] = useState('2025-26');
  const [rSem, setRSem] = useState('Sem 3');
  const [rInternal, setRInternal] = useState('30');
  const [rSemester, setRSemester] = useState('45');
  const [rTopicsRaw, setRTopicsRaw] = useState('');

  // Upload state
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<{
    upload: UploadHistoryItem;
    errors: string[];
  } | null>(null);

  // Directory forms (Admin)
  const [fId, setFId] = useState('');
  const [fName, setFName] = useState('');
  const [fDept, setFDept] = useState('Computer Science');
  const [fEmail, setFEmail] = useState('');
  const [fSpec, setFSpec] = useState('');

  const [subCode, setSubCode] = useState('');
  const [subName, setSubName] = useState('');
  const [subDept, setSubDept] = useState('Computer Science');
  const [subSem, setSubSem] = useState('Sem 3');
  const [subCredits, setSubCredits] = useState('4');

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [stRes, recRes, facRes, subRes] = await Promise.all([
        apiFetch<{ students: StudentRecord[] }>('/api/students'),
        apiFetch<{ records: AcademicRecordItem[] }>('/api/records'),
        apiFetch<{ faculty: FacultyMember[] }>('/api/faculty'),
        apiFetch<{ subjects: SubjectItem[] }>('/api/subjects'),
      ]);
      setStudents(stRes.students);
      setRecords(recRes.records);
      setFacultyList(facRes.faculty);
      setSubjectsList(subRes.subjects);
      if (!rStudentId && stRes.students.length > 0) {
        setRStudentId(stRes.students[0].studentId);
      }
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load data.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const handleSaveStudent = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      if (editingStudentId) {
        await apiFetch(`/api/students/${encodeURIComponent(editingStudentId)}`, {
          method: 'PUT',
          body: JSON.stringify({
            studentName: sName.trim(),
            department: sDept.trim(),
            academicYear: sYear.trim(),
            semester: sSem.trim(),
            email: sEmail.trim() || null,
          }),
        });
        setMessage({ type: 'ok', text: `Updated student ${editingStudentId}.` });
      } else {
        await apiFetch('/api/students', {
          method: 'POST',
          body: JSON.stringify({
            studentId: sId.trim().toUpperCase(),
            studentName: sName.trim(),
            department: sDept.trim(),
            academicYear: sYear.trim(),
            semester: sSem.trim(),
            email: sEmail.trim() || null,
          }),
        });
        setMessage({ type: 'ok', text: `Added student ${sId.trim().toUpperCase()}.` });
      }
      setEditingStudentId(null);
      setSId('');
      setSName('');
      setSEmail('');
      await fetchAll();
      await onDataChanged();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save student.' });
    }
  };

  const handleDeleteStudent = async (sid: string) => {
    setMessage(null);
    try {
      await apiFetch(`/api/students/${encodeURIComponent(sid)}`, { method: 'DELETE' });
      setMessage({ type: 'ok', text: `Removed student ${sid} and associated records.` });
      await fetchAll();
      await onDataChanged();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to delete student.' });
    }
  };

  const handleIssueCredentials = async (e: FormEvent) => {
    e.preventDefault();
    if (!credTarget) return;
    setMessage(null);
    try {
      await apiFetch('/api/auth/issue-account', {
        method: 'POST',
        body: JSON.stringify({
          username: credUsername.trim().toLowerCase(),
          password: credPassword,
          fullName: credTarget.name,
          email: credTarget.email || `${credUsername.trim().toLowerCase()}@college.edu`,
          role: credTarget.role,
          studentId: credTarget.role === 'student' ? credTarget.id : null,
          facultyId: credTarget.role === 'faculty' ? credTarget.id : null,
          department: credTarget.department,
        }),
      });
      setMessage({
        type: 'ok',
        text: `Login issued for ${credTarget.name} (username: ${credUsername.trim().toLowerCase()}, role: ${credTarget.role}).`,
      });
      setCredTarget(null);
      setCredPassword('');
      await fetchAll();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to issue login.' });
    }
  };

  const handleAddRecord = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    const internal = Number(rInternal);
    const semMarks = Number(rSemester);
    if (!Number.isFinite(internal) || !Number.isFinite(semMarks) || internal < 0 || semMarks < 0) {
      setMessage({ type: 'error', text: 'Enter valid numeric internal and semester marks.' });
      return;
    }

    const topicScores = rTopicsRaw
      .split(';')
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => {
        const [topic, scoreStr] = item.split(':');
        const score = Number(scoreStr);
        return topic?.trim() && Number.isFinite(score)
          ? { topic: topic.trim(), score, maxScore: 100 }
          : null;
      })
      .filter((x): x is { topic: string; score: number; maxScore: number } => x !== null);

    try {
      await apiFetch('/api/records', {
        method: 'POST',
        body: JSON.stringify({
          studentId: rStudentId.trim().toUpperCase(),
          subjectName: rSubject.trim(),
          department: rDept.trim(),
          academicYear: rYear.trim(),
          semester: rSem.trim(),
          internalMarks: internal,
          semesterMarks: semMarks,
          totalMarks: Number((internal + semMarks).toFixed(1)),
          maxMarks: 100,
          topicScores: topicScores.length > 0 ? topicScores : null,
        }),
      });
      setMessage({
        type: 'ok',
        text: `Saved ${rSubject} marks for ${rStudentId} and refreshed knowledge gap analysis.`,
      });
      setRTopicsRaw('');
      await fetchAll();
      await onDataChanged();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save marks.' });
    }
  };

  const handleDeleteRecord = async (id: number) => {
    setMessage(null);
    try {
      await apiFetch(`/api/records/${id}`, { method: 'DELETE' });
      setMessage({ type: 'ok', text: 'Academic record deleted and gap analysis updated.' });
      await fetchAll();
      await onDataChanged();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to delete record.' });
    }
  };

  const handleFileUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!uploadFile) {
      setMessage({ type: 'error', text: 'Please select a .csv, .xlsx, or .xls file first.' });
      return;
    }
    setUploading(true);
    setMessage(null);
    setUploadResult(null);
    try {
      const formData = new FormData();
      formData.append('file', uploadFile);

      const memToken = getMemorySessionToken();
      let token = memToken;
      if (!token && auth.currentUser) {
        token = await auth.currentUser.getIdToken();
      }
      const headers = new Headers();
      if (token) headers.set('Authorization', `Bearer ${token}`);

      const res = await fetch('/api/records/upload', {
        method: 'POST',
        headers,
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || 'Upload failed.');
      }

      setUploadResult(json);
      setMessage({
        type: 'ok',
        text: `Processed ${json.upload.totalRows} rows: ${json.upload.insertedRows} inserted, ${json.upload.duplicateRows} duplicates skipped, ${json.upload.invalidRows} invalid.`,
      });
      setUploadFile(null);
      await fetchAll();
      await onDataChanged();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Upload failed.' });
    } finally {
      setUploading(false);
    }
  };

  const downloadCsvTemplate = () => {
    const csv = [
      'Student ID,Student Name,Department,Academic Year,Semester,Subject Name,Internal Marks,Semester Marks,Total Marks,Topic Scores',
      'S101,Meera Patel,Computer Science,2025-26,Sem 3,Python,32,50,82,""',
      'S101,Meera Patel,Computer Science,2025-26,Sem 3,DBMS,16,25,41,"Normalization:32;SQL Queries:38"',
      'S101,Meera Patel,Computer Science,2025-26,Sem 3,Java,29,44,73,""',
    ].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'scholagap_upload_template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleAddFaculty = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      await apiFetch('/api/faculty', {
        method: 'POST',
        body: JSON.stringify({
          facultyId: fId.trim().toUpperCase(),
          facultyName: fName.trim(),
          department: fDept.trim(),
          email: fEmail.trim() || null,
          specialization: fSpec.trim() || null,
        }),
      });
      setMessage({ type: 'ok', text: `Added faculty member ${fName.trim()}.` });
      setFId('');
      setFName('');
      setFEmail('');
      setFSpec('');
      await fetchAll();
      await onDataChanged();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to add faculty.' });
    }
  };

  const handleAddSubject = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      await apiFetch('/api/subjects', {
        method: 'POST',
        body: JSON.stringify({
          subjectCode: subCode.trim().toUpperCase(),
          subjectName: subName.trim(),
          department: subDept.trim(),
          semester: subSem.trim(),
          credits: Number(subCredits) || 4,
        }),
      });
      setMessage({ type: 'ok', text: `Added subject ${subName.trim()}.` });
      setSubCode('');
      setSubName('');
      await fetchAll();
      await onDataChanged();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to add subject.' });
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1">
        {(
          [
            { id: 'students', label: `Students (${students.length})` },
            { id: 'records', label: `Academic Records (${records.length})` },
            { id: 'upload', label: 'Excel / CSV Upload' },
            ...(role === 'admin' ? [{ id: 'directory', label: 'Faculty & Subjects' }] : []),
          ] as { id: typeof subTab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setSubTab(tab.id);
              setMessage(null);
            }}
            className={`whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-medium transition-colors ${
              subTab === tab.id
                ? 'bg-white text-navy-900 shadow-sm'
                : 'text-slate-600 hover:text-navy-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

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

      {loading ? (
        <div className="flex h-48 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-teal-600" />
          Loading records...
        </div>
      ) : null}

      {/* STUDENTS TAB */}
      {!loading && subTab === 'students' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveStudent}
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <h2 className="font-display text-base font-bold text-navy-900">
              {editingStudentId ? `Edit Student ${editingStudentId}` : 'Add Student Details'}
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Student ID</label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingStudentId)}
                  placeholder="e.g. S006"
                  value={sId}
                  onChange={(e) => setSId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Student Name</label>
                <input
                  type="text"
                  required
                  placeholder="Full name"
                  value={sName}
                  onChange={(e) => setSName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Department</label>
                <input
                  type="text"
                  required
                  value={sDept}
                  onChange={(e) => setSDept(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Academic Year</label>
                <input
                  type="text"
                  required
                  value={sYear}
                  onChange={(e) => setSYear(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Semester</label>
                <input
                  type="text"
                  required
                  value={sSem}
                  onChange={(e) => setSSem(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Email (optional)</label>
                <input
                  type="email"
                  placeholder="student@college.edu"
                  value={sEmail}
                  onChange={(e) => setSEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="mt-4 flex items-center gap-2.5">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
              >
                <Plus className="h-3.5 w-3.5" />
                {editingStudentId ? 'Save Changes' : 'Add Student'}
              </button>
              {editingStudentId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingStudentId(null);
                    setSId('');
                    setSName('');
                    setSEmail('');
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Student ID</th>
                    <th className="px-5 py-3">Name</th>
                    <th className="px-5 py-3">Department</th>
                    <th className="px-5 py-3">Year / Sem</th>
                    <th className="px-5 py-3">Portal Login</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {students.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">
                        No students added yet. Use the form above or upload a CSV/Excel file.
                      </td>
                    </tr>
                  ) : (
                    students.map((st) => (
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
                        <td className="px-5 py-3 text-slate-600">
                          {st.academicYear} · {st.semester}
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-600">
                          {st.hasLogin ? `Active (${st.username})` : 'Not issued'}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onInspectStudent(st.studentId)}
                              className="rounded-md border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-100"
                              title="View profile & gaps"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingStudentId(st.studentId);
                                setSId(st.studentId);
                                setSName(st.studentName);
                                setSDept(st.department);
                                setSYear(st.academicYear);
                                setSSem(st.semester);
                                setSEmail(st.email ?? '');
                              }}
                              className="rounded-md border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-100"
                              title="Edit student"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            {role === 'admin' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCredTarget({
                                    role: 'student',
                                    id: st.studentId,
                                    name: st.studentName,
                                    email: st.email ?? `${st.studentId.toLowerCase()}@college.edu`,
                                    department: st.department,
                                  });
                                  setCredUsername(st.studentId.toLowerCase());
                                  setCredPassword('');
                                }}
                                className="rounded-md border border-teal-300 p-1.5 text-teal-700 hover:bg-teal-50"
                                title="Issue or reset login"
                              >
                                <KeyRound className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteStudent(st.studentId)}
                              className="rounded-md border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                              title="Delete student"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ACADEMIC RECORDS TAB */}
      {!loading && subTab === 'records' && (
        <div className="space-y-6">
          <form onSubmit={handleAddRecord} className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-display text-base font-bold text-navy-900">
              Record Individual Subject Marks
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Saving a record automatically re-runs knowledge gap detection for that Student ID.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Student ID</label>
                <select
                  required
                  value={rStudentId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setRStudentId(id);
                    const found = students.find((s) => s.studentId === id);
                    if (found) {
                      setRDept(found.department);
                      setRYear(found.academicYear);
                      setRSem(found.semester);
                    }
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Select student</option>
                  {students.map((s) => (
                    <option key={s.studentId} value={s.studentId}>
                      {s.studentId} — {s.studentName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Subject Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. DBMS"
                  value={rSubject}
                  onChange={(e) => setRSubject(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Internal Marks</label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={100}
                  required
                  value={rInternal}
                  onChange={(e) => setRInternal(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Semester Marks</label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={100}
                  required
                  value={rSemester}
                  onChange={(e) => setRSemester(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Academic Year</label>
                <input
                  type="text"
                  required
                  value={rYear}
                  onChange={(e) => setRYear(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Semester</label>
                <input
                  type="text"
                  required
                  value={rSem}
                  onChange={(e) => setRSem(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Optional Topic Scores (format: Normalization:35; SQL:42)
                </label>
                <input
                  type="text"
                  placeholder="Leave blank if only subject-level marks are available"
                  value={rTopicsRaw}
                  onChange={(e) => setRTopicsRaw(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                Computed Total:{' '}
                <strong className="font-mono text-navy-900">
                  {(Number(rInternal) || 0) + (Number(rSemester) || 0)} / 100
                </strong>
              </span>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Save Academic Record
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Student ID</th>
                    <th className="px-5 py-3">Subject</th>
                    <th className="px-5 py-3">Term</th>
                    <th className="px-5 py-3 text-right">Internal</th>
                    <th className="px-5 py-3 text-right">Semester</th>
                    <th className="px-5 py-3 text-right">Total</th>
                    <th className="px-5 py-3">Evaluation</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {records.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-500">
                        No academic marks recorded yet.
                      </td>
                    </tr>
                  ) : (
                    records.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3 font-mono font-semibold text-navy-900">
                          {r.studentId}
                        </td>
                        <td className="px-5 py-3 font-medium text-slate-900">
                          {r.subjectName}
                          {r.topicScores && r.topicScores.length > 0 && (
                            <span className="ml-2 text-[11px] text-teal-700">
                              ({r.topicScores.length} topics)
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-600">
                          {r.academicYear} · {r.semester}
                        </td>
                        <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700">
                          {r.internalMarks}
                        </td>
                        <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700">
                          {r.semesterMarks}
                        </td>
                        <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-navy-900">
                          {r.totalMarks}/{r.maxMarks}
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
                        <td className="px-5 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteRecord(r.id)}
                            className="rounded-md border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                            title="Delete record"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* EXCEL / CSV UPLOAD TAB */}
      {!loading && subTab === 'upload' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-bold text-navy-900">
                  Bulk Upload Academic Data (Excel / CSV)
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Validates numeric ranges, detects duplicate student-subject-semester rows both
                  within the file and against PostgreSQL, and runs knowledge gap detection after
                  import.
                </p>
              </div>
              <button
                type="button"
                onClick={downloadCsvTemplate}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-navy-900 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Download CSV Template
              </button>
            </div>

            <form onSubmit={handleFileUpload} className="mt-6 space-y-4">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center transition-colors hover:border-teal-600 hover:bg-teal-50/40">
                <Upload className="h-8 w-8 text-teal-600" />
                <span className="mt-3 text-sm font-semibold text-navy-900">
                  {uploadFile ? uploadFile.name : 'Choose a .csv, .xlsx, or .xls spreadsheet'}
                </span>
                <span className="mt-1 text-xs text-slate-500">
                  Columns: Student ID, Student Name, Department, Academic Year, Semester, Subject
                  Name, Internal Marks, Semester Marks, Total Marks
                </span>
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                  className="sr-only"
                />
              </label>

              <button
                type="submit"
                disabled={!uploadFile || uploading}
                className="inline-flex items-center gap-2 rounded-lg bg-navy-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
              >
                {uploading && <Loader2 className="h-4 w-4 animate-spin" />}
                Validate, Import &amp; Analyze
              </button>
            </form>

            {uploadResult && (
              <div className="mt-6 border-t border-slate-200 pt-5">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-slate-500">Total Rows</p>
                    <p className="font-mono text-lg font-semibold text-navy-900">
                      {uploadResult.upload.totalRows}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Inserted</p>
                    <p className="font-mono text-lg font-semibold text-teal-700">
                      {uploadResult.upload.insertedRows}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Duplicates Skipped</p>
                    <p className="font-mono text-lg font-semibold text-amber-700">
                      {uploadResult.upload.duplicateRows}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Invalid Rows</p>
                    <p className="font-mono text-lg font-semibold text-red-700">
                      {uploadResult.upload.invalidRows}
                    </p>
                  </div>
                </div>
                {uploadResult.errors.length > 0 && (
                  <ul className="mt-4 space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    {uploadResult.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* DIRECTORY TAB (ADMIN ONLY) */}
      {!loading && subTab === 'directory' && role === 'admin' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Faculty management */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-display text-base font-bold text-navy-900">Faculty Directory</h2>
            <form onSubmit={handleAddFaculty} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                placeholder="Faculty ID (e.g. F003)"
                value={fId}
                onChange={(e) => setFId(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Full Name"
                value={fName}
                onChange={(e) => setFName(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Department"
                value={fDept}
                onChange={(e) => setFDept(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="email"
                placeholder="Email"
                value={fEmail}
                onChange={(e) => setFEmail(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="Specialization"
                value={fSpec}
                onChange={(e) => setFSpec(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
              />
              <button
                type="submit"
                className="rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 sm:col-span-2"
              >
                Add Faculty Member
              </button>
            </form>

            <div className="divide-y divide-slate-100 border-t border-slate-200 pt-2">
              {facultyList.map((f) => (
                <div key={f.facultyId} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-medium text-navy-900">
                      {f.facultyName}{' '}
                      <span className="font-mono text-xs text-slate-500">({f.facultyId})</span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {f.department}
                      {f.hasLogin ? ` · Login: ${f.username}` : ' · No login'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCredTarget({
                          role: 'faculty',
                          id: f.facultyId,
                          name: f.facultyName,
                          email: f.email ?? `${f.facultyId.toLowerCase()}@college.edu`,
                          department: f.department,
                        });
                        setCredUsername(f.facultyId.toLowerCase());
                        setCredPassword('');
                      }}
                      className="rounded-md border border-teal-300 p-1.5 text-teal-700 hover:bg-teal-50"
                      title="Issue faculty login"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/faculty/${encodeURIComponent(f.facultyId)}`, {
                          method: 'DELETE',
                        });
                        await fetchAll();
                        await onDataChanged();
                      }}
                      className="rounded-md border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                      title="Remove faculty"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Subjects management */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-display text-base font-bold text-navy-900">Subjects Catalog</h2>
            <form onSubmit={handleAddSubject} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                placeholder="Code (e.g. CS401)"
                value={subCode}
                onChange={(e) => setSubCode(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Subject Name"
                value={subName}
                onChange={(e) => setSubName(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Department"
                value={subDept}
                onChange={(e) => setSubDept(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  placeholder="Sem"
                  value={subSem}
                  onChange={(e) => setSubSem(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  min={1}
                  max={10}
                  required
                  placeholder="Credits"
                  value={subCredits}
                  onChange={(e) => setSubCredits(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 sm:col-span-2"
              >
                Add Subject
              </button>
            </form>

            <div className="divide-y divide-slate-100 border-t border-slate-200 pt-2">
              {subjectsList.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-medium text-navy-900">
                      {s.subjectName}{' '}
                      <span className="font-mono text-xs text-slate-500">({s.subjectCode})</span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {s.department} · {s.semester} · {s.credits} credits
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/subjects/${s.id}`, { method: 'DELETE' });
                      await fetchAll();
                      await onDataChanged();
                    }}
                    className="rounded-md border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                    title="Delete subject"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Credential issuance modal */}
      {credTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleIssueCredentials}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <h3 className="font-display text-lg font-bold text-navy-900">
              Issue Portal Login
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Create or reset password credentials for {credTarget.name} ({credTarget.id},{' '}
              {credTarget.role}).
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Username</label>
                <input
                  type="text"
                  required
                  value={credUsername}
                  onChange={(e) => setCredUsername(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Set Password (min 6 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={credPassword}
                  onChange={(e) => setCredPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCredTarget(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
              >
                Save Credentials
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
