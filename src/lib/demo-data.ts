import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  academicRecords,
  faculty,
  students,
  subjects,
  type TopicScore,
} from '../db/schema.ts';
import { runKnowledgeGapAnalysis } from './analytics.ts';

interface DemoRecordSeed {
  studentId: string;
  subjectCode: string;
  subjectName: string;
  department: string;
  academicYear: string;
  semester: string;
  internalMarks: number;
  semesterMarks: number;
  totalMarks: number;
  topicScores?: TopicScore[] | null;
}

const DEMO_SUBJECTS = [
  { subjectCode: 'CS301', subjectName: 'Python', department: 'Computer Science', semester: 'Sem 3', credits: 4, description: 'Programming fundamentals, data structures, and scripting with Python.' },
  { subjectCode: 'CS302', subjectName: 'DBMS', department: 'Computer Science', semester: 'Sem 3', credits: 4, description: 'Relational database modeling, SQL queries, normalization, and transactions.' },
  { subjectCode: 'CS303', subjectName: 'Java', department: 'Computer Science', semester: 'Sem 3', credits: 4, description: 'Object-oriented programming, collections, exception handling, and multithreading.' },
  { subjectCode: 'CS304', subjectName: 'Data Structures', department: 'Computer Science', semester: 'Sem 2', credits: 4, description: 'Linear structures, trees, graphs, sorting, and algorithm complexity.' },
  { subjectCode: 'IT301', subjectName: 'Computer Networks', department: 'Information Technology', semester: 'Sem 3', credits: 3, description: 'OSI/TCP-IP stack, subnetting, routing protocols, and network security basics.' },
];

const DEMO_FACULTY = [
  { facultyId: 'F001', facultyName: 'Dr. Meera Subramanian', department: 'Computer Science', email: 'meera.demo@college.edu', specialization: 'Database Systems & Data Mining' },
  { facultyId: 'F002', facultyName: 'Prof. Arjun Nair', department: 'Information Technology', email: 'arjun.demo@college.edu', specialization: 'Distributed Networks & Python' },
];

const DEMO_STUDENTS = [
  { studentId: 'S001', studentName: 'Ananya Krishnan', department: 'Computer Science', academicYear: '2025-26', semester: 'Sem 3', email: 's001.demo@college.edu' },
  { studentId: 'S002', studentName: 'Rohan Deshmukh', department: 'Computer Science', academicYear: '2025-26', semester: 'Sem 3', email: 's002.demo@college.edu' },
  { studentId: 'S003', studentName: 'Karthik Rajan', department: 'Computer Science', academicYear: '2025-26', semester: 'Sem 3', email: 's003.demo@college.edu' },
  { studentId: 'S004', studentName: 'Priya Menon', department: 'Information Technology', academicYear: '2025-26', semester: 'Sem 3', email: 's004.demo@college.edu' },
  { studentId: 'S005', studentName: 'Siddharth Iyer', department: 'Information Technology', academicYear: '2025-26', semester: 'Sem 3', email: 's005.demo@college.edu' },
];

const DEMO_RECORDS: DemoRecordSeed[] = [
  // Exact prompt demonstration records for S001: Python 85, DBMS 40, Java 75
  {
    studentId: 'S001',
    subjectCode: 'CS301',
    subjectName: 'Python',
    department: 'Computer Science',
    academicYear: '2025-26',
    semester: 'Sem 3',
    internalMarks: 34,
    semesterMarks: 51,
    totalMarks: 85,
  },
  {
    studentId: 'S001',
    subjectCode: 'CS302',
    subjectName: 'DBMS',
    department: 'Computer Science',
    academicYear: '2025-26',
    semester: 'Sem 3',
    internalMarks: 16,
    semesterMarks: 24,
    totalMarks: 40,
    topicScores: [
      { topic: 'ER Modeling', score: 62, maxScore: 100 },
      { topic: 'Database Normalization', score: 34, maxScore: 100 },
      { topic: 'SQL Queries & Joins', score: 29, maxScore: 100 },
      { topic: 'Transactions & ACID', score: 38, maxScore: 100 },
    ],
  },
  {
    studentId: 'S001',
    subjectCode: 'CS303',
    subjectName: 'Java',
    department: 'Computer Science',
    academicYear: '2025-26',
    semester: 'Sem 3',
    internalMarks: 30,
    semesterMarks: 45,
    totalMarks: 75,
  },
  // Historical Sem 2 record for S001 to show performance trends
  {
    studentId: 'S001',
    subjectCode: 'CS304',
    subjectName: 'Data Structures',
    department: 'Computer Science',
    academicYear: '2025-26',
    semester: 'Sem 2',
    internalMarks: 28,
    semesterMarks: 44,
    totalMarks: 72,
  },

  // Exact prompt demonstration records for S002: Python 45, DBMS 90, Java 80
  {
    studentId: 'S002',
    subjectCode: 'CS301',
    subjectName: 'Python',
    department: 'Computer Science',
    academicYear: '2025-26',
    semester: 'Sem 3',
    internalMarks: 18,
    semesterMarks: 27,
    totalMarks: 45,
    topicScores: [
      { topic: 'Control Flow & Functions', score: 58, maxScore: 100 },
      { topic: 'Lists & Dictionaries', score: 39, maxScore: 100 },
      { topic: 'Object-Oriented Python', score: 38, maxScore: 100 },
    ],
  },
  {
    studentId: 'S002',
    subjectCode: 'CS302',
    subjectName: 'DBMS',
    department: 'Computer Science',
    academicYear: '2025-26',
    semester: 'Sem 3',
    internalMarks: 36,
    semesterMarks: 54,
    totalMarks: 90,
  },
  {
    studentId: 'S002',
    subjectCode: 'CS303',
    subjectName: 'Java',
    department: 'Computer Science',
    academicYear: '2025-26',
    semester: 'Sem 3',
    internalMarks: 32,
    semesterMarks: 48,
    totalMarks: 80,
  },
  {
    studentId: 'S002',
    subjectCode: 'CS304',
    subjectName: 'Data Structures',
    department: 'Computer Science',
    academicYear: '2025-26',
    semester: 'Sem 2',
    internalMarks: 26,
    semesterMarks: 40,
    totalMarks: 66,
  },

  // Exact prompt demonstration records for S003: Python 70, DBMS 55, Java 35
  {
    studentId: 'S003',
    subjectCode: 'CS301',
    subjectName: 'Python',
    department: 'Computer Science',
    academicYear: '2025-26',
    semester: 'Sem 3',
    internalMarks: 28,
    semesterMarks: 42,
    totalMarks: 70,
  },
  {
    studentId: 'S003',
    subjectCode: 'CS302',
    subjectName: 'DBMS',
    department: 'Computer Science',
    academicYear: '2025-26',
    semester: 'Sem 3',
    internalMarks: 22,
    semesterMarks: 33,
    totalMarks: 55,
  },
  {
    studentId: 'S003',
    subjectCode: 'CS303',
    subjectName: 'Java',
    department: 'Computer Science',
    academicYear: '2025-26',
    semester: 'Sem 3',
    internalMarks: 14,
    semesterMarks: 21,
    totalMarks: 35,
  },
  {
    studentId: 'S003',
    subjectCode: 'CS304',
    subjectName: 'Data Structures',
    department: 'Computer Science',
    academicYear: '2025-26',
    semester: 'Sem 2',
    internalMarks: 24,
    semesterMarks: 34,
    totalMarks: 58,
  },

  // Additional IT department DEMO DATA records
  {
    studentId: 'S004',
    subjectCode: 'CS301',
    subjectName: 'Python',
    department: 'Information Technology',
    academicYear: '2025-26',
    semester: 'Sem 3',
    internalMarks: 33,
    semesterMarks: 50,
    totalMarks: 83,
  },
  {
    studentId: 'S004',
    subjectCode: 'CS302',
    subjectName: 'DBMS',
    department: 'Information Technology',
    academicYear: '2025-26',
    semester: 'Sem 3',
    internalMarks: 31,
    semesterMarks: 47,
    totalMarks: 78,
  },
  {
    studentId: 'S004',
    subjectCode: 'IT301',
    subjectName: 'Computer Networks',
    department: 'Information Technology',
    academicYear: '2025-26',
    semester: 'Sem 3',
    internalMarks: 35,
    semesterMarks: 53,
    totalMarks: 88,
  },
  {
    studentId: 'S004',
    subjectCode: 'CS304',
    subjectName: 'Data Structures',
    department: 'Information Technology',
    academicYear: '2025-26',
    semester: 'Sem 2',
    internalMarks: 32,
    semesterMarks: 47,
    totalMarks: 79,
  },
  {
    studentId: 'S005',
    subjectCode: 'CS301',
    subjectName: 'Python',
    department: 'Information Technology',
    academicYear: '2025-26',
    semester: 'Sem 3',
    internalMarks: 25,
    semesterMarks: 37,
    totalMarks: 62,
  },
  {
    studentId: 'S005',
    subjectCode: 'CS302',
    subjectName: 'DBMS',
    department: 'Information Technology',
    academicYear: '2025-26',
    semester: 'Sem 3',
    internalMarks: 29,
    semesterMarks: 43,
    totalMarks: 72,
  },
  {
    studentId: 'S005',
    subjectCode: 'IT301',
    subjectName: 'Computer Networks',
    department: 'Information Technology',
    academicYear: '2025-26',
    semester: 'Sem 3',
    internalMarks: 17,
    semesterMarks: 25,
    totalMarks: 42,
  },
  {
    studentId: 'S005',
    subjectCode: 'CS304',
    subjectName: 'Data Structures',
    department: 'Information Technology',
    academicYear: '2025-26',
    semester: 'Sem 2',
    internalMarks: 27,
    semesterMarks: 38,
    totalMarks: 65,
  },
];

export async function loadDemoDataset(): Promise<{
  studentsAdded: number;
  recordsAdded: number;
  analysis: Awaited<ReturnType<typeof runKnowledgeGapAnalysis>>;
}> {
  // 1. Insert subjects
  const subjectIdMap = new Map<string, number>();
  for (const s of DEMO_SUBJECTS) {
    await db.insert(subjects).values(s).onConflictDoNothing();
    const [row] = await db
      .select()
      .from(subjects)
      .where(eq(subjects.subjectName, s.subjectName))
      .limit(1);
    if (row) subjectIdMap.set(s.subjectName, row.id);
  }

  // 2. Insert faculty
  for (const f of DEMO_FACULTY) {
    await db
      .insert(faculty)
      .values({ ...f, isDemoData: true })
      .onConflictDoNothing();
  }

  // 3. Insert students
  let studentsAdded = 0;
  for (const st of DEMO_STUDENTS) {
    const existing = await db
      .select({ id: students.id })
      .from(students)
      .where(eq(students.studentId, st.studentId))
      .limit(1);
    if (existing.length === 0) {
      await db.insert(students).values({ ...st, isDemoData: true });
      studentsAdded += 1;
    }
  }

  // 4. Insert academic records
  let recordsAdded = 0;
  for (const r of DEMO_RECORDS) {
    const subjectId = subjectIdMap.get(r.subjectName);
    if (!subjectId) continue;
    const inserted = await db
      .insert(academicRecords)
      .values({
        studentId: r.studentId,
        subjectId,
        subjectName: r.subjectName,
        department: r.department,
        academicYear: r.academicYear,
        semester: r.semester,
        internalMarks: r.internalMarks,
        semesterMarks: r.semesterMarks,
        totalMarks: r.totalMarks,
        maxMarks: 100,
        topicScores: r.topicScores ?? null,
        isDemoData: true,
      })
      .onConflictDoNothing()
      .returning({ id: academicRecords.id });
    if (inserted.length > 0) recordsAdded += 1;
  }

  // 5. Run real knowledge gap detection & personalized recommendation generation
  const analysis = await runKnowledgeGapAnalysis();

  return { studentsAdded, recordsAdded, analysis };
}

export async function clearDemoDataset(): Promise<{ removedStudents: number }> {
  const deletedStudents = await db
    .delete(students)
    .where(eq(students.isDemoData, true))
    .returning({ id: students.id });
  await db.delete(faculty).where(eq(faculty.isDemoData, true));
  await runKnowledgeGapAnalysis();
  return { removedStudents: deletedStudents.length };
}
