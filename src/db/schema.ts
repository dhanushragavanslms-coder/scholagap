import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export type UserRole = 'admin' | 'faculty' | 'student';
export type DetectionScope = 'subject' | 'topic';
export type PerformanceLevel = 'Good' | 'Moderate' | 'Needs Improvement';
export type GapSeverity = 'None' | 'Moderate' | 'Critical';
export type RecommendationStatus = 'Pending' | 'In Progress' | 'Completed';
export type ResourceType = 'Revision' | 'Practice' | 'Reading' | 'Exercise';

export interface TopicScore {
  topic: string;
  score: number;
  maxScore: number;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(),
  firebaseUid: text('firebase_uid').unique(),
  email: text('email').notNull(),
  passwordHash: text('password_hash'),
  fullName: text('full_name').notNull(),
  role: text('role').$type<UserRole>().notNull().default('student'),
  studentId: text('student_id'),
  facultyId: text('faculty_id'),
  department: text('department'),
  isDemoData: boolean('is_demo_data').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const students = pgTable('students', {
  id: serial('id').primaryKey(),
  studentId: text('student_id').notNull().unique(),
  studentName: text('student_name').notNull(),
  department: text('department').notNull(),
  academicYear: text('academic_year').notNull(),
  semester: text('semester').notNull(),
  email: text('email'),
  isDemoData: boolean('is_demo_data').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const faculty = pgTable('faculty', {
  id: serial('id').primaryKey(),
  facultyId: text('faculty_id').notNull().unique(),
  facultyName: text('faculty_name').notNull(),
  department: text('department').notNull(),
  email: text('email'),
  specialization: text('specialization'),
  isDemoData: boolean('is_demo_data').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const subjects = pgTable('subjects', {
  id: serial('id').primaryKey(),
  subjectCode: text('subject_code').notNull().unique(),
  subjectName: text('subject_name').notNull().unique(),
  department: text('department').notNull(),
  semester: text('semester').notNull(),
  credits: integer('credits').notNull().default(4),
  description: text('description'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const academicRecords = pgTable(
  'academic_records',
  {
    id: serial('id').primaryKey(),
    studentId: text('student_id')
      .notNull()
      .references(() => students.studentId, { onDelete: 'cascade' }),
    subjectId: integer('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    subjectName: text('subject_name').notNull(),
    department: text('department').notNull(),
    academicYear: text('academic_year').notNull(),
    semester: text('semester').notNull(),
    internalMarks: real('internal_marks').notNull(),
    semesterMarks: real('semester_marks').notNull(),
    totalMarks: real('total_marks').notNull(),
    maxMarks: real('max_marks').notNull().default(100),
    topicScores: jsonb('topic_scores').$type<TopicScore[] | null>(),
    isDemoData: boolean('is_demo_data').notNull().default(false),
    recordedAt: timestamp('recorded_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('academic_records_unique_idx').on(
      table.studentId,
      table.subjectName,
      table.academicYear,
      table.semester,
    ),
  ],
);

export const knowledgeGaps = pgTable('knowledge_gaps', {
  id: serial('id').primaryKey(),
  studentId: text('student_id')
    .notNull()
    .references(() => students.studentId, { onDelete: 'cascade' }),
  recordId: integer('record_id').references(() => academicRecords.id, {
    onDelete: 'cascade',
  }),
  subjectName: text('subject_name').notNull(),
  topicName: text('topic_name'),
  detectionScope: text('detection_scope').$type<DetectionScope>().notNull().default('subject'),
  totalMarks: real('total_marks').notNull(),
  maxMarks: real('max_marks').notNull().default(100),
  percentage: real('percentage').notNull(),
  performanceLevel: text('performance_level').$type<PerformanceLevel>().notNull(),
  gapDetected: boolean('gap_detected').notNull().default(false),
  severity: text('severity').$type<GapSeverity>().notNull().default('None'),
  academicYear: text('academic_year').notNull(),
  semester: text('semester').notNull(),
  analyzedAt: timestamp('analyzed_at').defaultNow().notNull(),
});

export const learningRecommendations = pgTable('learning_recommendations', {
  id: serial('id').primaryKey(),
  studentId: text('student_id')
    .notNull()
    .references(() => students.studentId, { onDelete: 'cascade' }),
  gapId: integer('gap_id').references(() => knowledgeGaps.id, {
    onDelete: 'set null',
  }),
  subjectName: text('subject_name').notNull(),
  topicName: text('topic_name'),
  activityTitle: text('activity_title').notNull(),
  description: text('description').notNull(),
  resourceType: text('resource_type').$type<ResourceType>().notNull().default('Revision'),
  status: text('status').$type<RecommendationStatus>().notNull().default('Pending'),
  reviewedByFaculty: text('reviewed_by_faculty'),
  facultyNotes: text('faculty_notes'),
  isAutoGenerated: boolean('is_auto_generated').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const reports = pgTable('reports', {
  id: serial('id').primaryKey(),
  reportType: text('report_type').notNull(),
  title: text('title').notNull(),
  scopeId: text('scope_id'),
  generatedBy: text('generated_by').notNull(),
  generatedByRole: text('generated_by_role').$type<UserRole>().notNull(),
  format: text('format').notNull(),
  rowCount: integer('row_count').notNull().default(0),
  summaryJson: jsonb('summary_json').$type<Record<string, unknown> | null>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const systemSettings = pgTable('system_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  goodThreshold: real('good_threshold').notNull().default(75),
  moderateThreshold: real('moderate_threshold').notNull().default(50),
  updatedBy: text('updated_by'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const uploadHistory = pgTable('upload_history', {
  id: serial('id').primaryKey(),
  fileName: text('file_name').notNull(),
  uploadedBy: text('uploaded_by').notNull(),
  totalRows: integer('total_rows').notNull().default(0),
  insertedRows: integer('inserted_rows').notNull().default(0),
  duplicateRows: integer('duplicate_rows').notNull().default(0),
  invalidRows: integer('invalid_rows').notNull().default(0),
  status: text('status').notNull().default('Completed'),
  errorSummary: jsonb('error_summary').$type<string[] | null>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const studentsRelations = relations(students, ({ many }) => ({
  academicRecords: many(academicRecords),
  knowledgeGaps: many(knowledgeGaps),
  recommendations: many(learningRecommendations),
}));

export const academicRecordsRelations = relations(academicRecords, ({ one, many }) => ({
  student: one(students, {
    fields: [academicRecords.studentId],
    references: [students.studentId],
  }),
  subject: one(subjects, {
    fields: [academicRecords.subjectId],
    references: [subjects.id],
  }),
  gaps: many(knowledgeGaps),
}));
