import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { and, asc, desc, eq, or } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  academicRecords,
  faculty,
  knowledgeGaps,
  learningRecommendations,
  reports,
  students,
  subjects,
  systemSettings,
  uploadHistory,
  users,
  type TopicScore,
  type UserRole,
} from './src/db/schema.ts';
import {
  classifyPerformance,
  getDashboardAnalytics,
  getStudentPortalData,
  getThresholds,
  runKnowledgeGapAnalysis,
} from './src/lib/analytics.ts';
import { clearDemoDataset, loadDemoDataset } from './src/lib/demo-data.ts';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
} from './src/lib/security.ts';
import { requireAuth, requireRole, type AuthRequest } from './src/middleware/auth.ts';

const app = express();
const PORT = Number(process.env['PORT'] || 3000);

app.use(express.json({ limit: '2mb' }));

// File upload handler (in-memory only, strict size and extension limits)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (['.csv', '.xlsx', '.xls'].includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only .csv, .xlsx, and .xls files are supported.'));
    }
  },
});

const topicScoreSchema = z.object({
  topic: z.string().trim().min(1).max(120),
  score: z.number().finite().min(0).max(1000),
  maxScore: z.number().finite().positive().max(1000).default(100),
});

const studentSchema = z.object({
  studentId: z.string().trim().min(1).max(40),
  studentName: z.string().trim().min(1).max(120),
  department: z.string().trim().min(1).max(100),
  academicYear: z.string().trim().min(1).max(30),
  semester: z.string().trim().min(1).max(30),
  email: z.string().trim().email().optional().or(z.literal('')).nullable(),
});

const recordSchema = z.object({
  studentId: z.string().trim().min(1).max(40),
  subjectName: z.string().trim().min(1).max(120),
  subjectCode: z.string().trim().max(30).optional(),
  department: z.string().trim().min(1).max(100),
  academicYear: z.string().trim().min(1).max(30),
  semester: z.string().trim().min(1).max(30),
  internalMarks: z.number().finite().min(0).max(100),
  semesterMarks: z.number().finite().min(0).max(100),
  totalMarks: z.number().finite().min(0).max(100).optional(),
  maxMarks: z.number().finite().positive().max(200).default(100),
  topicScores: z.array(topicScoreSchema).optional().nullable(),
});

async function ensureSubjectExists(
  subjectName: string,
  department: string,
  semester: string,
  subjectCode?: string,
): Promise<number> {
  const cleanName = subjectName.trim();
  const existing = await db
    .select()
    .from(subjects)
    .where(eq(subjects.subjectName, cleanName))
    .limit(1);
  if (existing.length > 0) return existing[0].id;

  const baseCode = (subjectCode?.trim() || cleanName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6))
    .toUpperCase() || 'SUB';
  let candidateCode = baseCode;
  let suffix = 1;
  while (true) {
    const conflict = await db
      .select({ id: subjects.id })
      .from(subjects)
      .where(eq(subjects.subjectCode, candidateCode))
      .limit(1);
    if (conflict.length === 0) break;
    suffix += 1;
    candidateCode = `${baseCode}${suffix}`;
  }

  const [created] = await db
    .insert(subjects)
    .values({
      subjectCode: candidateCode,
      subjectName: cleanName,
      department: department.trim() || 'General',
      semester: semester.trim() || 'Sem 1',
      credits: 4,
    })
    .returning({ id: subjects.id });
  return created.id;
}

// ---------- Health & Auth Status ----------
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.get('/api/auth/status', async (_req: Request, res: Response) => {
  try {
    const envAdminConfigured = Boolean(process.env['ADMIN_PASSWORD']?.trim());
    const admins = await db
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.role, 'admin'));
    const hasPasswordAdmin = admins.some((a) => Boolean(a.passwordHash));
    res.json({
      needsAdminSetup: !envAdminConfigured && !hasPasswordAdmin,
      envAdminConfigured,
    });
  } catch (error) {
    console.error('Auth status check failed:', error);
    res.status(500).json({ error: 'Unable to check authentication status.' });
  }
});

// One-time first-run admin credential claim (locks once claimed or env var is set)
app.post('/api/auth/setup-admin', async (req: Request, res: Response) => {
  try {
    if (process.env['ADMIN_PASSWORD']?.trim()) {
      res.status(409).json({ error: 'Admin password is already configured via environment.' });
      return;
    }
    const existingAdmins = await db
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.role, 'admin'));
    if (existingAdmins.some((a) => Boolean(a.passwordHash))) {
      res.status(409).json({ error: 'An admin password account has already been initialized.' });
      return;
    }

    const parsed = z
      .object({
        username: z.string().trim().min(3).max(40).default('admin'),
        fullName: z.string().trim().min(2).max(100).default('System Administrator'),
        email: z.string().trim().email().default('admin@college.edu'),
        password: z.string().min(6).max(128),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid username, email, and password (min 6 characters).' });
      return;
    }

    const usernameLower = parsed.data.username.toLowerCase();
    const passwordHash = hashPassword(parsed.data.password);

    const [created] = await db
      .insert(users)
      .values({
        username: usernameLower,
        email: parsed.data.email.toLowerCase(),
        passwordHash,
        fullName: parsed.data.fullName,
        role: 'admin',
        department: 'Administration',
        isDemoData: false,
      })
      .onConflictDoUpdate({
        target: users.username,
        set: {
          passwordHash,
          fullName: parsed.data.fullName,
          email: parsed.data.email.toLowerCase(),
          role: 'admin',
        },
      })
      .returning();

    const token = signSessionToken({
      userId: created.id,
      username: created.username,
      email: created.email,
      fullName: created.fullName,
      role: created.role,
      studentId: created.studentId,
      facultyId: created.facultyId,
      department: created.department,
    });

    res.status(201).json({
      token,
      user: {
        id: created.id,
        username: created.username,
        email: created.email,
        fullName: created.fullName,
        role: created.role,
        studentId: created.studentId,
        facultyId: created.facultyId,
        department: created.department,
        authProvider: 'password',
      },
    });
  } catch (error) {
    console.error('Admin setup failed:', error);
    res.status(500).json({ error: 'Failed to initialize admin account.' });
  }
});

// Username + Password + Role login
app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const parsed = z
      .object({
        username: z.string().trim().min(1).max(120),
        password: z.string().min(1).max(128),
        role: z.enum(['admin', 'faculty', 'student']),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Username, password, and role are required.' });
      return;
    }

    const inputUsername = parsed.data.username.trim();
    const usernameLower = inputUsername.toLowerCase();
    const envAdminPassword = process.env['ADMIN_PASSWORD']?.trim();

    // Environment-configured admin override (never exposes password in client).
    if (
      envAdminPassword &&
      parsed.data.role === 'admin' &&
      (usernameLower === 'admin' || usernameLower === 'administrator') &&
      parsed.data.password === envAdminPassword
    ) {
      const [adminRow] = await db
        .insert(users)
        .values({
          username: 'admin',
          email: 'admin@college.edu',
          fullName: 'System Administrator',
          role: 'admin',
          department: 'Administration',
        })
        .onConflictDoUpdate({
          target: users.username,
          set: { role: 'admin' },
        })
        .returning();

      const token = signSessionToken({
        userId: adminRow.id,
        username: adminRow.username,
        email: adminRow.email,
        fullName: adminRow.fullName,
        role: 'admin',
        studentId: null,
        facultyId: null,
        department: adminRow.department,
      });

      res.json({
        token,
        user: {
          id: adminRow.id,
          username: adminRow.username,
          email: adminRow.email,
          fullName: adminRow.fullName,
          role: 'admin',
          studentId: null,
          facultyId: null,
          department: adminRow.department,
          authProvider: 'password',
        },
      });
      return;
    }

    // Match user by username OR email OR studentId (case-insensitive normalization)
    const matched = await db
      .select()
      .from(users)
      .where(
        or(
          eq(users.username, usernameLower),
          eq(users.username, inputUsername),
          eq(users.email, usernameLower),
          eq(users.studentId, inputUsername.toUpperCase()),
          eq(users.facultyId, inputUsername.toUpperCase()),
        ),
      )
      .limit(1);

    if (matched.length === 0) {
      res.status(401).json({ error: 'Invalid credentials for the selected role.' });
      return;
    }

    const user = matched[0];
    if (user.role !== parsed.data.role) {
      res.status(403).json({
        error: `This account is registered as "${user.role}". Please select the matching role.`,
      });
      return;
    }

    if (!user.passwordHash || !verifyPassword(parsed.data.password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const token = signSessionToken({
      userId: user.id,
      username: user.username,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      studentId: user.studentId,
      facultyId: user.facultyId,
      department: user.department,
    });

    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        studentId: user.studentId,
        facultyId: user.facultyId,
        department: user.department,
        authProvider: 'password',
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Unable to sign in right now. Please try again.' });
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res: Response) => {
  res.json({ user: req.authUser });
});

// Admin issues/updates login credentials for students, faculty, or admins
app.post(
  '/api/auth/issue-account',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z
        .object({
          username: z.string().trim().min(2).max(60),
          password: z.string().min(6).max(128),
          fullName: z.string().trim().min(1).max(120),
          email: z.string().trim().email(),
          role: z.enum(['admin', 'faculty', 'student']),
          studentId: z.string().trim().optional().nullable(),
          facultyId: z.string().trim().optional().nullable(),
          department: z.string().trim().optional().nullable(),
        })
        .safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({ error: 'Please complete all fields (password min 6 chars).' });
        return;
      }

      const usernameLower = parsed.data.username.toLowerCase();
      const passwordHash = hashPassword(parsed.data.password);

      const [account] = await db
        .insert(users)
        .values({
          username: usernameLower,
          email: parsed.data.email.toLowerCase(),
          passwordHash,
          fullName: parsed.data.fullName,
          role: parsed.data.role,
          studentId: parsed.data.role === 'student' ? parsed.data.studentId?.toUpperCase() || null : null,
          facultyId: parsed.data.role === 'faculty' ? parsed.data.facultyId?.toUpperCase() || null : null,
          department: parsed.data.department || null,
        })
        .onConflictDoUpdate({
          target: users.username,
          set: {
            passwordHash,
            email: parsed.data.email.toLowerCase(),
            fullName: parsed.data.fullName,
            role: parsed.data.role,
            studentId: parsed.data.role === 'student' ? parsed.data.studentId?.toUpperCase() || null : null,
            facultyId: parsed.data.role === 'faculty' ? parsed.data.facultyId?.toUpperCase() || null : null,
            department: parsed.data.department || null,
          },
        })
        .returning({
          id: users.id,
          username: users.username,
          role: users.role,
          studentId: users.studentId,
          facultyId: users.facultyId,
        });

      res.status(201).json({ account });
    } catch (error) {
      console.error('Issue account failed:', error);
      res.status(500).json({ error: 'Failed to create or update account credentials.' });
    }
  },
);

// ---------- Threshold Settings ----------
app.get('/api/settings/thresholds', requireAuth, async (_req: AuthRequest, res: Response) => {
  try {
    const thresholds = await getThresholds();
    res.json({ thresholds });
  } catch (error) {
    console.error('Get thresholds error:', error);
    res.status(500).json({ error: 'Failed to load thresholds.' });
  }
});

app.put(
  '/api/settings/thresholds',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z
        .object({
          goodThreshold: z.number().finite().min(10).max(100),
          moderateThreshold: z.number().finite().min(1).max(99),
        })
        .safeParse(req.body);

      if (!parsed.success || parsed.data.moderateThreshold >= parsed.data.goodThreshold) {
        res.status(400).json({
          error: 'Moderate threshold must be strictly lower than the Good threshold (1–100).',
        });
        return;
      }

      const [updated] = await db
        .insert(systemSettings)
        .values({
          key: 'gap_thresholds',
          goodThreshold: parsed.data.goodThreshold,
          moderateThreshold: parsed.data.moderateThreshold,
          updatedBy: req.authUser?.fullName ?? req.authUser?.username ?? 'Admin',
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: systemSettings.key,
          set: {
            goodThreshold: parsed.data.goodThreshold,
            moderateThreshold: parsed.data.moderateThreshold,
            updatedBy: req.authUser?.fullName ?? req.authUser?.username ?? 'Admin',
            updatedAt: new Date(),
          },
        })
        .returning();

      const analysis = await runKnowledgeGapAnalysis();

      res.json({
        thresholds: {
          goodThreshold: Number(updated.goodThreshold),
          moderateThreshold: Number(updated.moderateThreshold),
          updatedBy: updated.updatedBy,
          updatedAt: updated.updatedAt.toISOString(),
        },
        analysis,
      });
    } catch (error) {
      console.error('Update thresholds failed:', error);
      res.status(500).json({ error: 'Failed to save thresholds.' });
    }
  },
);

// ---------- Demo Data ----------
app.post(
  '/api/demo/load',
  requireAuth,
  requireRole('admin', 'faculty'),
  async (_req: AuthRequest, res: Response) => {
    try {
      const result = await loadDemoDataset();
      res.json({ ok: true, ...result });
    } catch (error) {
      console.error('Load demo data failed:', error);
      res.status(500).json({ error: 'Failed to load demo dataset.' });
    }
  },
);

app.delete(
  '/api/demo/clear',
  requireAuth,
  requireRole('admin'),
  async (_req: AuthRequest, res: Response) => {
    try {
      const result = await clearDemoDataset();
      res.json({ ok: true, ...result });
    } catch (error) {
      console.error('Clear demo data failed:', error);
      res.status(500).json({ error: 'Failed to clear demo dataset.' });
    }
  },
);

// ---------- Dashboard Analytics ----------
app.get(
  '/api/analytics/dashboard',
  requireAuth,
  requireRole('admin', 'faculty'),
  async (req: AuthRequest, res: Response) => {
    try {
      const department = typeof req.query['department'] === 'string' ? req.query['department'] : undefined;
      const semester = typeof req.query['semester'] === 'string' ? req.query['semester'] : undefined;
      const academicYear = typeof req.query['academicYear'] === 'string' ? req.query['academicYear'] : undefined;

      const analytics = await getDashboardAnalytics({ department, semester, academicYear });
      res.json(analytics);
    } catch (error) {
      console.error('Analytics endpoint failed:', error);
      res.status(500).json({ error: 'Failed to load academic analytics.' });
    }
  },
);

// ---------- Student Self-Service Portal ----------
app.get('/api/student/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const authUser = req.authUser!;
    if (authUser.role !== 'student') {
      res.status(403).json({ error: 'This endpoint is for student accounts only.' });
      return;
    }

    if (!authUser.studentId) {
      res.status(404).json({
        error: 'Your account is not yet linked to a Student ID. Please ask Admin to link your Student ID.',
      });
      return;
    }

    const portalData = await getStudentPortalData(authUser.studentId);
    if (!portalData) {
      res.status(404).json({
        error: `No student record found for Student ID ${authUser.studentId}.`,
      });
      return;
    }

    res.json(portalData);
  } catch (error) {
    console.error('Student portal error:', error);
    res.status(500).json({ error: 'Unable to load your academic profile.' });
  }
});

// ---------- Students CRUD ----------
app.get(
  '/api/students',
  requireAuth,
  requireRole('admin', 'faculty'),
  async (_req: AuthRequest, res: Response) => {
    try {
      const [allStudents, allUsers] = await Promise.all([
        db.select().from(students).orderBy(asc(students.studentId)),
        db.select({ studentId: users.studentId, username: users.username }).from(users),
      ]);
      const loginMap = new Map<string, string>();
      for (const u of allUsers) {
        if (u.studentId) loginMap.set(u.studentId, u.username);
      }

      res.json({
        students: allStudents.map((s) => ({
          ...s,
          hasLogin: loginMap.has(s.studentId),
          username: loginMap.get(s.studentId) ?? null,
          createdAt: s.createdAt.toISOString(),
        })),
      });
    } catch (error) {
      console.error('List students error:', error);
      res.status(500).json({ error: 'Failed to load students.' });
    }
  },
);

app.get('/api/students/:studentId', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const requestedId = String(req.params['studentId']).trim().toUpperCase();
    const user = req.authUser!;
    // Strict student isolation: students may never access another student's data.
    if (user.role === 'student' && user.studentId?.toUpperCase() !== requestedId) {
      res.status(403).json({ error: 'Access denied. You can only view your own academic records.' });
      return;
    }

    const portalData = await getStudentPortalData(requestedId);
    if (!portalData) {
      res.status(404).json({ error: 'Student record not found.' });
      return;
    }
    res.json(portalData);
  } catch (error) {
    console.error('Get student detail error:', error);
    res.status(500).json({ error: 'Failed to load student details.' });
  }
});

app.post(
  '/api/students',
  requireAuth,
  requireRole('admin', 'faculty'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = studentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid student information. Check required fields.' });
        return;
      }

      const sid = parsed.data.studentId.toUpperCase();
      const existing = await db
        .select({ id: students.id })
        .from(students)
        .where(eq(students.studentId, sid))
        .limit(1);
      if (existing.length > 0) {
        res.status(409).json({ error: `Duplicate Student ID: ${sid} already exists.` });
        return;
      }

      const [created] = await db
        .insert(students)
        .values({
          studentId: sid,
          studentName: parsed.data.studentName,
          department: parsed.data.department,
          academicYear: parsed.data.academicYear,
          semester: parsed.data.semester,
          email: parsed.data.email ? parsed.data.email.toLowerCase() : null,
          isDemoData: false,
        })
        .returning();

      res.status(201).json({
        student: { ...created, createdAt: created.createdAt.toISOString() },
      });
    } catch (error) {
      console.error('Create student error:', error);
      res.status(500).json({ error: 'Failed to add student.' });
    }
  },
);

app.put(
  '/api/students/:studentId',
  requireAuth,
  requireRole('admin', 'faculty'),
  async (req: AuthRequest, res: Response) => {
    try {
      const sid = String(req.params['studentId']).trim().toUpperCase();
      const parsed = studentSchema.omit({ studentId: true }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid student update payload.' });
        return;
      }

      const [updated] = await db
        .update(students)
        .set({
          studentName: parsed.data.studentName,
          department: parsed.data.department,
          academicYear: parsed.data.academicYear,
          semester: parsed.data.semester,
          email: parsed.data.email ? parsed.data.email.toLowerCase() : null,
        })
        .where(eq(students.studentId, sid))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }

      res.json({ student: { ...updated, createdAt: updated.createdAt.toISOString() } });
    } catch (error) {
      console.error('Update student error:', error);
      res.status(500).json({ error: 'Failed to update student.' });
    }
  },
);

app.delete(
  '/api/students/:studentId',
  requireAuth,
  requireRole('admin', 'faculty'),
  async (req: AuthRequest, res: Response) => {
    try {
      const sid = String(req.params['studentId']).trim().toUpperCase();
      const [deleted] = await db
        .delete(students)
        .where(eq(students.studentId, sid))
        .returning({ studentId: students.studentId });

      if (!deleted) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }
      res.json({ ok: true, studentId: deleted.studentId });
    } catch (error) {
      console.error('Delete student error:', error);
      res.status(500).json({ error: 'Failed to delete student.' });
    }
  },
);

// ---------- Faculty CRUD ----------
app.get(
  '/api/faculty',
  requireAuth,
  requireRole('admin', 'faculty'),
  async (_req: AuthRequest, res: Response) => {
    try {
      const [rows, userRows] = await Promise.all([
        db.select().from(faculty).orderBy(asc(faculty.facultyId)),
        db.select({ facultyId: users.facultyId, username: users.username }).from(users),
      ]);
      const loginMap = new Map<string, string>();
      for (const u of userRows) {
        if (u.facultyId) loginMap.set(u.facultyId, u.username);
      }

      res.json({
        faculty: rows.map((f) => ({
          ...f,
          hasLogin: loginMap.has(f.facultyId),
          username: loginMap.get(f.facultyId) ?? null,
          createdAt: f.createdAt.toISOString(),
        })),
      });
    } catch (error) {
      console.error('List faculty error:', error);
      res.status(500).json({ error: 'Failed to load faculty directory.' });
    }
  },
);

app.post(
  '/api/faculty',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z
        .object({
          facultyId: z.string().trim().min(1).max(40),
          facultyName: z.string().trim().min(1).max(120),
          department: z.string().trim().min(1).max(100),
          email: z.string().trim().email().optional().or(z.literal('')).nullable(),
          specialization: z.string().trim().max(150).optional().nullable(),
        })
        .safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({ error: 'Please provide valid faculty details.' });
        return;
      }

      const fid = parsed.data.facultyId.toUpperCase();
      const [created] = await db
        .insert(faculty)
        .values({
          facultyId: fid,
          facultyName: parsed.data.facultyName,
          department: parsed.data.department,
          email: parsed.data.email ? parsed.data.email.toLowerCase() : null,
          specialization: parsed.data.specialization || null,
          isDemoData: false,
        })
        .returning();

      res.status(201).json({ faculty: { ...created, createdAt: created.createdAt.toISOString() } });
    } catch (error) {
      console.error('Create faculty error:', error);
      res.status(500).json({ error: 'Failed to add faculty member (ID may already exist).' });
    }
  },
);

app.delete(
  '/api/faculty/:facultyId',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res: Response) => {
    try {
      const fid = String(req.params['facultyId']).trim().toUpperCase();
      await db.delete(faculty).where(eq(faculty.facultyId, fid));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete faculty error:', error);
      res.status(500).json({ error: 'Failed to remove faculty member.' });
    }
  },
);

// ---------- Subjects CRUD ----------
app.get('/api/subjects', requireAuth, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db.select().from(subjects).orderBy(asc(subjects.subjectName));
    res.json({ subjects: rows });
  } catch (error) {
    console.error('List subjects error:', error);
    res.status(500).json({ error: 'Failed to load subjects.' });
  }
});

app.post(
  '/api/subjects',
  requireAuth,
  requireRole('admin', 'faculty'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z
        .object({
          subjectCode: z.string().trim().min(2).max(20),
          subjectName: z.string().trim().min(2).max(120),
          department: z.string().trim().min(2).max(100),
          semester: z.string().trim().min(1).max(30),
          credits: z.number().int().min(1).max(10).default(4),
          description: z.string().trim().max(300).optional().nullable(),
        })
        .safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({ error: 'Please fill out all subject fields.' });
        return;
      }

      const [created] = await db
        .insert(subjects)
        .values({
          ...parsed.data,
          subjectCode: parsed.data.subjectCode.toUpperCase(),
          description: parsed.data.description || null,
        })
        .returning();

      res.status(201).json({ subject: created });
    } catch (error) {
      console.error('Create subject error:', error);
      res.status(500).json({ error: 'Subject code or name already exists.' });
    }
  },
);

app.delete(
  '/api/subjects/:id',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id)) {
        res.status(400).json({ error: 'Invalid subject ID.' });
        return;
      }
      await db.delete(subjects).where(eq(subjects.id, id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete subject error:', error);
      res.status(500).json({ error: 'Failed to delete subject.' });
    }
  },
);

// ---------- Academic Records CRUD ----------
app.get(
  '/api/records',
  requireAuth,
  requireRole('admin', 'faculty'),
  async (req: AuthRequest, res: Response) => {
    try {
      const thresholds = await getThresholds();
      const [rows, studentRows] = await Promise.all([
        db
          .select()
          .from(academicRecords)
          .orderBy(desc(academicRecords.recordedAt), asc(academicRecords.studentId)),
        db.select({ studentId: students.studentId, studentName: students.studentName }).from(students),
      ]);
      const studentMap = new Map(studentRows.map((s) => [s.studentId, s.studentName]));

      const filterStudent = typeof req.query['studentId'] === 'string' ? req.query['studentId'].trim().toUpperCase() : '';
      const filterSubject = typeof req.query['subjectName'] === 'string' ? req.query['subjectName'].trim().toLowerCase() : '';

      const enriched = rows
        .filter((r) => {
          if (filterStudent && r.studentId !== filterStudent) return false;
          if (filterSubject && r.subjectName.toLowerCase() !== filterSubject) return false;
          return true;
        })
        .map((r) => {
          const maxMarks = r.maxMarks > 0 ? r.maxMarks : 100;
          const pct = Number(((r.totalMarks / maxMarks) * 100).toFixed(1));
          const { level } = classifyPerformance(
            pct,
            thresholds.goodThreshold,
            thresholds.moderateThreshold,
          );
          return {
            ...r,
            studentName: studentMap.get(r.studentId) ?? r.studentId,
            maxMarks,
            percentage: pct,
            performanceLevel: level,
            topicScores: r.topicScores ?? null,
            recordedAt: r.recordedAt.toISOString(),
          };
        });

      res.json({ records: enriched });
    } catch (error) {
      console.error('List records error:', error);
      res.status(500).json({ error: 'Failed to load academic records.' });
    }
  },
);

app.post(
  '/api/records',
  requireAuth,
  requireRole('admin', 'faculty'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = recordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid marks record. Verify internal, semester, and total marks.' });
        return;
      }

      const sid = parsed.data.studentId.toUpperCase();
      const [student] = await db
        .select()
        .from(students)
        .where(eq(students.studentId, sid))
        .limit(1);
      if (!student) {
        res.status(404).json({ error: `Student ID ${sid} does not exist. Add the student first.` });
        return;
      }

      const computedTotal =
        parsed.data.totalMarks !== undefined
          ? parsed.data.totalMarks
          : Number((parsed.data.internalMarks + parsed.data.semesterMarks).toFixed(1));

      if (computedTotal > parsed.data.maxMarks) {
        res.status(400).json({ error: `Total marks (${computedTotal}) cannot exceed max marks (${parsed.data.maxMarks}).` });
        return;
      }

      const duplicate = await db
        .select({ id: academicRecords.id })
        .from(academicRecords)
        .where(
          and(
            eq(academicRecords.studentId, sid),
            eq(academicRecords.subjectName, parsed.data.subjectName),
            eq(academicRecords.academicYear, parsed.data.academicYear),
            eq(academicRecords.semester, parsed.data.semester),
          ),
        )
        .limit(1);

      if (duplicate.length > 0) {
        res.status(409).json({
          error: `Duplicate record: ${sid} already has ${parsed.data.subjectName} for ${parsed.data.academicYear} ${parsed.data.semester}.`,
        });
        return;
      }

      const subjectId = await ensureSubjectExists(
        parsed.data.subjectName,
        parsed.data.department,
        parsed.data.semester,
        parsed.data.subjectCode,
      );

      const [created] = await db
        .insert(academicRecords)
        .values({
          studentId: sid,
          subjectId,
          subjectName: parsed.data.subjectName,
          department: parsed.data.department,
          academicYear: parsed.data.academicYear,
          semester: parsed.data.semester,
          internalMarks: parsed.data.internalMarks,
          semesterMarks: parsed.data.semesterMarks,
          totalMarks: computedTotal,
          maxMarks: parsed.data.maxMarks,
          topicScores:
            parsed.data.topicScores && parsed.data.topicScores.length > 0
              ? parsed.data.topicScores
              : null,
          isDemoData: false,
        })
        .returning();

      await runKnowledgeGapAnalysis(sid);

      res.status(201).json({
        record: { ...created, recordedAt: created.recordedAt.toISOString() },
      });
    } catch (error) {
      console.error('Create record error:', error);
      res.status(500).json({ error: 'Failed to save academic record.' });
    }
  },
);

app.put(
  '/api/records/:id',
  requireAuth,
  requireRole('admin', 'faculty'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id)) {
        res.status(400).json({ error: 'Invalid record ID.' });
        return;
      }

      const parsed = recordSchema
        .pick({
          internalMarks: true,
          semesterMarks: true,
          totalMarks: true,
          maxMarks: true,
          topicScores: true,
        })
        .safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid marks values.' });
        return;
      }

      const total =
        parsed.data.totalMarks !== undefined
          ? parsed.data.totalMarks
          : Number((parsed.data.internalMarks + parsed.data.semesterMarks).toFixed(1));

      if (total > parsed.data.maxMarks) {
        res.status(400).json({ error: 'Total marks cannot exceed max marks.' });
        return;
      }

      const [updated] = await db
        .update(academicRecords)
        .set({
          internalMarks: parsed.data.internalMarks,
          semesterMarks: parsed.data.semesterMarks,
          totalMarks: total,
          maxMarks: parsed.data.maxMarks,
          topicScores:
            parsed.data.topicScores && parsed.data.topicScores.length > 0
              ? parsed.data.topicScores
              : null,
        })
        .where(eq(academicRecords.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Record not found.' });
        return;
      }

      await runKnowledgeGapAnalysis(updated.studentId);
      res.json({ record: { ...updated, recordedAt: updated.recordedAt.toISOString() } });
    } catch (error) {
      console.error('Update record error:', error);
      res.status(500).json({ error: 'Failed to update academic record.' });
    }
  },
);

app.delete(
  '/api/records/:id',
  requireAuth,
  requireRole('admin', 'faculty'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id)) {
        res.status(400).json({ error: 'Invalid record ID.' });
        return;
      }
      const [deleted] = await db
        .delete(academicRecords)
        .where(eq(academicRecords.id, id))
        .returning({ studentId: academicRecords.studentId });
      if (!deleted) {
        res.status(404).json({ error: 'Record not found.' });
        return;
      }
      await runKnowledgeGapAnalysis(deleted.studentId);
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete record error:', error);
      res.status(500).json({ error: 'Failed to delete academic record.' });
    }
  },
);

// ---------- CSV / Excel Upload ----------
function normalizeRowKeys(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    out[k.toLowerCase().replace(/[^a-z0-9]/g, '')] = v;
  }
  return out;
}

function getField(row: Record<string, unknown>, ...keys: string[]): string {
  for (const k of keys) {
    const val = row[k];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

function parseTopicScoresCell(raw: string): TopicScore[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const valid = parsed
        .filter((x) => x && typeof x.topic === 'string' && Number.isFinite(Number(x.score)))
        .map((x) => ({
          topic: String(x.topic).trim(),
          score: Number(x.score),
          maxScore: Number(x.maxScore) > 0 ? Number(x.maxScore) : 100,
        }));
      return valid.length > 0 ? valid : null;
    }
  } catch {
    // Support "Normalization:35; SQL:42" shorthand format
    const pairs = raw.split(';').map((s) => s.trim()).filter(Boolean);
    const list: TopicScore[] = [];
    for (const pair of pairs) {
      const [topic, scoreStr] = pair.split(':');
      const score = Number(scoreStr);
      if (topic?.trim() && Number.isFinite(score) && score >= 0 && score <= 100) {
        list.push({ topic: topic.trim(), score, maxScore: 100 });
      }
    }
    if (list.length > 0) return list;
  }
  return null;
}

app.post(
  '/api/records/upload',
  requireAuth,
  requireRole('admin', 'faculty'),
  upload.single('file'),
  async (req: AuthRequest, res: Response) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Please select a CSV or Excel (.xlsx/.xls) file.' });
        return;
      }

      const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        res.status(400).json({ error: 'The uploaded spreadsheet contains no sheets.' });
        return;
      }

      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        workbook.Sheets[firstSheetName],
        { defval: '' },
      );

      if (rawRows.length === 0) {
        res.status(400).json({ error: 'The uploaded file contains no data rows.' });
        return;
      }

      const seenInFile = new Set<string>();
      const errors: string[] = [];
      let insertedRows = 0;
      let duplicateRows = 0;
      let invalidRows = 0;

      for (let i = 0; i < rawRows.length; i++) {
        const rowNum = i + 2; // 1-indexed + header row
        const row = normalizeRowKeys(rawRows[i]);

        const studentId = getField(row, 'studentid', 'id', 'sid', 'regno').toUpperCase();
        const studentName = getField(row, 'studentname', 'name', 'fullname');
        const department = getField(row, 'department', 'dept') || 'Computer Science';
        const academicYear = getField(row, 'academicyear', 'year') || '2025-26';
        const semester = getField(row, 'semester', 'sem') || 'Sem 3';
        const subjectName = getField(row, 'subjectname', 'subject', 'course');
        const internalRaw = getField(row, 'internalmarks', 'internal', 'ia');
        const semesterRaw = getField(row, 'semestermarks', 'semmarks', 'external', 'externalmarks');
        const totalRaw = getField(row, 'totalmarks', 'total', 'marks', 'score');
        const maxMarksRaw = getField(row, 'maxmarks', 'max');
        const email = getField(row, 'email');
        const topicRaw = getField(row, 'topicscores', 'topics');

        if (!studentId || !subjectName) {
          invalidRows += 1;
          errors.push(`Row ${rowNum}: Missing required Student ID or Subject Name.`);
          continue;
        }

        const internalMarks = internalRaw !== '' ? Number(internalRaw) : NaN;
        const semesterMarks = semesterRaw !== '' ? Number(semesterRaw) : NaN;
        let totalMarks = totalRaw !== '' ? Number(totalRaw) : NaN;
        const maxMarks = maxMarksRaw !== '' ? Number(maxMarksRaw) : 100;

        if (!Number.isFinite(totalMarks) && Number.isFinite(internalMarks) && Number.isFinite(semesterMarks)) {
          totalMarks = Number((internalMarks + semesterMarks).toFixed(1));
        }

        const finalInternal = Number.isFinite(internalMarks)
          ? internalMarks
          : Number.isFinite(totalMarks)
            ? Number((totalMarks * 0.4).toFixed(1))
            : NaN;
        const finalSemester = Number.isFinite(semesterMarks)
          ? semesterMarks
          : Number.isFinite(totalMarks)
            ? Number((totalMarks * 0.6).toFixed(1))
            : NaN;

        if (
          !Number.isFinite(totalMarks) ||
          !Number.isFinite(maxMarks) ||
          maxMarks <= 0 ||
          totalMarks < 0 ||
          totalMarks > maxMarks ||
          finalInternal < 0 ||
          finalSemester < 0
        ) {
          invalidRows += 1;
          errors.push(`Row ${rowNum} (${studentId} · ${subjectName}): Invalid marks value.`);
          continue;
        }

        const dedupeKey = `${studentId}|${subjectName.toLowerCase()}|${academicYear.toLowerCase()}|${semester.toLowerCase()}`;
        if (seenInFile.has(dedupeKey)) {
          duplicateRows += 1;
          errors.push(`Row ${rowNum} (${studentId} · ${subjectName}): Duplicate within uploaded file.`);
          continue;
        }
        seenInFile.add(dedupeKey);

        // Ensure student exists
        const existingStudent = await db
          .select({ id: students.id })
          .from(students)
          .where(eq(students.studentId, studentId))
          .limit(1);

        if (existingStudent.length === 0) {
          await db.insert(students).values({
            studentId,
            studentName: studentName || studentId,
            department,
            academicYear,
            semester,
            email: email || null,
            isDemoData: false,
          });
        }

        // Duplicate check against database
        const existingRecord = await db
          .select({ id: academicRecords.id })
          .from(academicRecords)
          .where(
            and(
              eq(academicRecords.studentId, studentId),
              eq(academicRecords.subjectName, subjectName),
              eq(academicRecords.academicYear, academicYear),
              eq(academicRecords.semester, semester),
            ),
          )
          .limit(1);

        if (existingRecord.length > 0) {
          duplicateRows += 1;
          errors.push(`Row ${rowNum} (${studentId} · ${subjectName}): Already exists in database.`);
          continue;
        }

        const subjectId = await ensureSubjectExists(subjectName, department, semester);
        const topicScores = parseTopicScoresCell(topicRaw);

        await db.insert(academicRecords).values({
          studentId,
          subjectId,
          subjectName,
          department,
          academicYear,
          semester,
          internalMarks: finalInternal,
          semesterMarks: finalSemester,
          totalMarks,
          maxMarks,
          topicScores,
          isDemoData: false,
        });
        insertedRows += 1;
      }

      const status =
        insertedRows === 0
          ? 'No New Records'
          : invalidRows > 0 || duplicateRows > 0
            ? 'Completed with Warnings'
            : 'Completed';

      const [log] = await db
        .insert(uploadHistory)
        .values({
          fileName: path.basename(req.file.originalname),
          uploadedBy: req.authUser?.fullName ?? req.authUser?.username ?? 'Staff',
          totalRows: rawRows.length,
          insertedRows,
          duplicateRows,
          invalidRows,
          status,
          errorSummary: errors.slice(0, 20),
        })
        .returning();

      const analysis = insertedRows > 0 ? await runKnowledgeGapAnalysis() : null;

      res.json({
        upload: {
          ...log,
          createdAt: log.createdAt.toISOString(),
        },
        errors: errors.slice(0, 20),
        analysis,
      });
    } catch (error) {
      console.error('Upload records failed:', error);
      res.status(500).json({ error: 'Failed to process uploaded file. Please check file format.' });
    }
  },
);

app.get(
  '/api/uploads/history',
  requireAuth,
  requireRole('admin', 'faculty'),
  async (_req: AuthRequest, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(uploadHistory)
        .orderBy(desc(uploadHistory.createdAt))
        .limit(25);
      res.json({
        uploads: rows.map((u) => ({ ...u, createdAt: u.createdAt.toISOString() })),
      });
    } catch (error) {
      console.error('Upload history error:', error);
      res.status(500).json({ error: 'Failed to load upload history.' });
    }
  },
);

// ---------- Knowledge Gaps ----------
app.get('/api/gaps', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.authUser!;
    const onlyGaps = req.query['onlyGaps'] === 'true';
    const scope = typeof req.query['scope'] === 'string' ? req.query['scope'] : 'all';

    let rows =
      user.role === 'student'
        ? user.studentId
          ? await db
              .select()
              .from(knowledgeGaps)
              .where(eq(knowledgeGaps.studentId, user.studentId))
              .orderBy(asc(knowledgeGaps.percentage))
          : []
        : await db
            .select()
            .from(knowledgeGaps)
            .orderBy(asc(knowledgeGaps.percentage), asc(knowledgeGaps.studentId));

    if (onlyGaps) rows = rows.filter((g) => g.gapDetected);
    if (scope === 'subject' || scope === 'topic') {
      rows = rows.filter((g) => g.detectionScope === scope);
    }

    const filterStudent =
      user.role !== 'student' && typeof req.query['studentId'] === 'string'
        ? req.query['studentId'].trim().toUpperCase()
        : '';
    if (filterStudent) {
      rows = rows.filter((g) => g.studentId === filterStudent);
    }

    const studentRows = await db
      .select({
        studentId: students.studentId,
        studentName: students.studentName,
        department: students.department,
      })
      .from(students);
    const studentMap = new Map(studentRows.map((s) => [s.studentId, s]));

    res.json({
      gaps: rows.map((g) => ({
        ...g,
        studentName: studentMap.get(g.studentId)?.studentName ?? g.studentId,
        department: studentMap.get(g.studentId)?.department ?? '',
        analyzedAt: g.analyzedAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('List gaps error:', error);
    res.status(500).json({ error: 'Failed to load knowledge gap analysis.' });
  }
});

app.post(
  '/api/gaps/analyze',
  requireAuth,
  requireRole('admin', 'faculty'),
  async (req: AuthRequest, res: Response) => {
    try {
      const targetStudentId =
        typeof req.body?.studentId === 'string' && req.body.studentId.trim()
          ? req.body.studentId.trim().toUpperCase()
          : undefined;
      const result = await runKnowledgeGapAnalysis(targetStudentId);
      res.json({ ok: true, ...result });
    } catch (error) {
      console.error('Manual gap analysis error:', error);
      res.status(500).json({ error: 'Failed to run knowledge gap analysis.' });
    }
  },
);

// ---------- Personalized Learning Recommendations ----------
app.get('/api/recommendations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.authUser!;
    const rows =
      user.role === 'student'
        ? user.studentId
          ? await db
              .select()
              .from(learningRecommendations)
              .where(eq(learningRecommendations.studentId, user.studentId))
              .orderBy(desc(learningRecommendations.updatedAt))
          : []
        : await db
            .select()
            .from(learningRecommendations)
            .orderBy(asc(learningRecommendations.studentId), desc(learningRecommendations.updatedAt));

    const studentRows = await db
      .select({ studentId: students.studentId, studentName: students.studentName })
      .from(students);
    const studentMap = new Map(studentRows.map((s) => [s.studentId, s.studentName]));

    const filterStudent =
      user.role !== 'student' && typeof req.query['studentId'] === 'string'
        ? req.query['studentId'].trim().toUpperCase()
        : '';

    const filtered = filterStudent ? rows.filter((r) => r.studentId === filterStudent) : rows;

    res.json({
      recommendations: filtered.map((r) => ({
        ...r,
        studentName: studentMap.get(r.studentId) ?? r.studentId,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('List recommendations error:', error);
    res.status(500).json({ error: 'Failed to load learning recommendations.' });
  }
});

app.post(
  '/api/recommendations',
  requireAuth,
  requireRole('admin', 'faculty'),
  async (req: AuthRequest, res: Response) => {
    try {
      const parsed = z
        .object({
          studentId: z.string().trim().min(1).max(40),
          subjectName: z.string().trim().min(1).max(120),
          topicName: z.string().trim().max(120).optional().nullable(),
          activityTitle: z.string().trim().min(2).max(160),
          description: z.string().trim().min(2).max(500),
          resourceType: z.enum(['Revision', 'Practice', 'Reading', 'Exercise']).default('Revision'),
          facultyNotes: z.string().trim().max(400).optional().nullable(),
        })
        .safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({ error: 'Please complete all recommendation fields.' });
        return;
      }

      const [created] = await db
        .insert(learningRecommendations)
        .values({
          studentId: parsed.data.studentId.toUpperCase(),
          subjectName: parsed.data.subjectName,
          topicName: parsed.data.topicName || null,
          activityTitle: parsed.data.activityTitle,
          description: parsed.data.description,
          resourceType: parsed.data.resourceType,
          status: 'Pending',
          reviewedByFaculty: req.authUser?.fullName ?? req.authUser?.username ?? 'Faculty',
          facultyNotes: parsed.data.facultyNotes || null,
          isAutoGenerated: false,
        })
        .returning();

      res.status(201).json({
        recommendation: {
          ...created,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        },
      });
    } catch (error) {
      console.error('Create recommendation error:', error);
      res.status(500).json({ error: 'Failed to create recommendation.' });
    }
  },
);

app.patch('/api/recommendations/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid recommendation ID.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(learningRecommendations)
      .where(eq(learningRecommendations.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Recommendation not found.' });
      return;
    }

    const user = req.authUser!;
    if (user.role === 'student') {
      if (user.studentId !== existing.studentId) {
        res.status(403).json({ error: 'You can only update your own learning activities.' });
        return;
      }
      const parsed = z
        .object({
          status: z.enum(['Pending', 'In Progress', 'Completed']),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid status value.' });
        return;
      }
      const [updated] = await db
        .update(learningRecommendations)
        .set({ status: parsed.data.status, updatedAt: new Date() })
        .where(eq(learningRecommendations.id, id))
        .returning();
      res.json({
        recommendation: {
          ...updated,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
        },
      });
      return;
    }

    const parsed = z
      .object({
        status: z.enum(['Pending', 'In Progress', 'Completed']).optional(),
        activityTitle: z.string().trim().min(2).max(160).optional(),
        description: z.string().trim().min(2).max(500).optional(),
        resourceType: z.enum(['Revision', 'Practice', 'Reading', 'Exercise']).optional(),
        facultyNotes: z.string().trim().max(400).optional().nullable(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid recommendation update fields.' });
      return;
    }

    const [updated] = await db
      .update(learningRecommendations)
      .set({
        ...(parsed.data.status ? { status: parsed.data.status } : {}),
        ...(parsed.data.activityTitle ? { activityTitle: parsed.data.activityTitle } : {}),
        ...(parsed.data.description ? { description: parsed.data.description } : {}),
        ...(parsed.data.resourceType ? { resourceType: parsed.data.resourceType } : {}),
        ...(parsed.data.facultyNotes !== undefined ? { facultyNotes: parsed.data.facultyNotes } : {}),
        reviewedByFaculty: user.fullName || user.username,
        updatedAt: new Date(),
      })
      .where(eq(learningRecommendations.id, id))
      .returning();

    res.json({
      recommendation: {
        ...updated,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Update recommendation error:', error);
    res.status(500).json({ error: 'Failed to update recommendation.' });
  }
});

app.delete(
  '/api/recommendations/:id',
  requireAuth,
  requireRole('admin', 'faculty'),
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id)) {
        res.status(400).json({ error: 'Invalid recommendation ID.' });
        return;
      }
      await db.delete(learningRecommendations).where(eq(learningRecommendations.id, id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete recommendation error:', error);
      res.status(500).json({ error: 'Failed to delete recommendation.' });
    }
  },
);

// ---------- Reports ----------
app.get('/api/reports', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.authUser!;
    const rows =
      user.role === 'student'
        ? user.studentId
          ? await db
              .select()
              .from(reports)
              .where(eq(reports.scopeId, user.studentId))
              .orderBy(desc(reports.createdAt))
              .limit(30)
          : []
        : await db.select().from(reports).orderBy(desc(reports.createdAt)).limit(40);

    res.json({
      reports: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    });
  } catch (error) {
    console.error('List reports error:', error);
    res.status(500).json({ error: 'Failed to load report history.' });
  }
});

app.post('/api/reports/generate', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = z
      .object({
        reportType: z.enum([
          'individual_student',
          'subject_wise',
          'knowledge_gap',
          'learning_recovery',
          'overall_analytics',
        ]),
        format: z.enum(['PDF', 'CSV']),
        studentId: z.string().trim().optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid report parameters.' });
      return;
    }

    const user = req.authUser!;
    const { reportType, format } = parsed.data;
    let scopeId: string | null = parsed.data.studentId?.trim().toUpperCase() || null;

    // Enforce strict RBAC on report generation
    if (user.role === 'student') {
      if (!user.studentId) {
        res.status(403).json({ error: 'Student ID not linked to your account.' });
        return;
      }
      if (reportType !== 'individual_student' && reportType !== 'learning_recovery' && reportType !== 'knowledge_gap') {
        res.status(403).json({ error: 'Students can only generate their own personal reports.' });
        return;
      }
      scopeId = user.studentId;
    }

    let title = '';
    let headers: string[] = [];
    let rows: (string | number)[][] = [];
    let summary: Record<string, string | number> = {};

    const analytics = await getDashboardAnalytics();

    if (reportType === 'individual_student') {
      if (!scopeId) {
        res.status(400).json({ error: 'Please select a Student ID for the individual report.' });
        return;
      }
      const studentData = await getStudentPortalData(scopeId);
      if (!studentData) {
        res.status(404).json({ error: `Student ${scopeId} not found.` });
        return;
      }
      title = `Individual Student Performance Report — ${studentData.student.studentName} (${scopeId})`;
      headers = ['Subject', 'Year', 'Semester', 'Internal', 'Semester', 'Total', 'Max', 'Percentage', 'Level'];
      rows = studentData.records.map((r) => [
        r.subjectName,
        r.academicYear,
        r.semester,
        r.internalMarks,
        r.semesterMarks,
        r.totalMarks,
        r.maxMarks,
        `${r.percentage}%`,
        r.performanceLevel,
      ]);
      summary = {
        Student: `${studentData.student.studentName} (${scopeId})`,
        Department: studentData.student.department,
        'Overall Average': `${studentData.overallAverage}%`,
        'Detected Gaps': studentData.weakSubjects.join(', ') || 'None',
        'Evaluation Thresholds': `Good >= ${studentData.thresholds.goodThreshold}% · Moderate >= ${studentData.thresholds.moderateThreshold}%`,
      };
    } else if (reportType === 'subject_wise') {
      title = 'Subject-wise Academic Performance Report';
      headers = ['Subject', 'Records', 'Average (%)', 'Highest (%)', 'Lowest (%)', 'Good', 'Moderate', 'Needs Improvement', 'Pass Rate (%)'];
      rows = analytics.subjectStats.map((s) => [
        s.subjectName,
        s.recordCount,
        s.average,
        s.highest,
        s.lowest,
        s.goodCount,
        s.moderateCount,
        s.needsImprovementCount,
        s.passRate,
      ]);
      summary = {
        'Total Subjects': analytics.subjectStats.length,
        'Total Records': analytics.kpis.totalRecords,
        'Overall Average': `${analytics.kpis.overallAverage}%`,
      };
    } else if (reportType === 'knowledge_gap') {
      const gapRows = scopeId
        ? await db.select().from(knowledgeGaps).where(and(eq(knowledgeGaps.studentId, scopeId), eq(knowledgeGaps.gapDetected, true)))
        : await db.select().from(knowledgeGaps).where(eq(knowledgeGaps.gapDetected, true));
      title = scopeId ? `Knowledge Gap Report — ${scopeId}` : 'College Knowledge Gap Report';
      headers = ['Student ID', 'Subject', 'Scope', 'Topic', 'Marks', 'Percentage (%)', 'Severity', 'Semester'];
      rows = gapRows.map((g) => [
        g.studentId,
        g.subjectName,
        g.detectionScope === 'topic' ? 'Topic-Level' : 'Subject-Level',
        g.topicName ?? '—',
        `${g.totalMarks}/${g.maxMarks}`,
        g.percentage,
        g.severity,
        `${g.academicYear} ${g.semester}`,
      ]);
      summary = {
        'Total Gaps Listed': gapRows.length,
        'Good Threshold': `>= ${analytics.thresholds.goodThreshold}%`,
        'Needs Improvement Below': `< ${analytics.thresholds.moderateThreshold}%`,
      };
    } else if (reportType === 'learning_recovery') {
      const recRows = scopeId
        ? await db.select().from(learningRecommendations).where(eq(learningRecommendations.studentId, scopeId))
        : await db.select().from(learningRecommendations);
      title = scopeId ? `Personalized Learning Recovery Plan — ${scopeId}` : 'Personalized Learning Recovery Report';
      headers = ['Student ID', 'Subject', 'Topic', 'Recommended Activity', 'Type', 'Status', 'Faculty Review'];
      rows = recRows.map((r) => [
        r.studentId,
        r.subjectName,
        r.topicName ?? 'Subject',
        r.activityTitle,
        r.resourceType,
        r.status,
        r.reviewedByFaculty ?? 'Auto-generated',
      ]);
      const completed = recRows.filter((r) => r.status === 'Completed').length;
      summary = {
        'Total Activities': recRows.length,
        Completed: completed,
        'Completion Rate': recRows.length ? `${((completed / recRows.length) * 100).toFixed(1)}%` : '0%',
      };
    } else {
      title = 'Overall Academic Analytics Report';
      headers = ['Student ID', 'Student Name', 'Department', 'Year', 'Records', 'Average (%)', 'Overall Level', 'Weak Subjects'];
      rows = analytics.studentSummaries.map((s) => [
        s.studentId,
        s.studentName,
        s.department,
        `${s.academicYear} ${s.semester}`,
        s.recordCount,
        s.average,
        s.overallLevel,
        s.weakSubjects.join(', ') || 'None',
      ]);
      summary = {
        'Total Students': analytics.kpis.totalStudents,
        'Total Records': analytics.kpis.totalRecords,
        'Students Needing Improvement': analytics.kpis.studentsNeedingImprovement,
        'Overall Average': `${analytics.kpis.overallAverage}%`,
        'Recovery Completion': `${analytics.kpis.recoveryCompletionRate}%`,
      };
    }

    const [savedReport] = await db
      .insert(reports)
      .values({
        reportType,
        title,
        scopeId,
        generatedBy: user.fullName || user.username,
        generatedByRole: user.role as UserRole,
        format,
        rowCount: rows.length,
        summaryJson: summary,
      })
      .returning();

    res.status(201).json({
      report: {
        ...savedReport,
        createdAt: savedReport.createdAt.toISOString(),
      },
      payload: {
        title,
        headers,
        rows,
        summary,
        generatedBy: user.fullName || user.username,
        generatedAt: savedReport.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error('Report generation failed:', error);
    res.status(500).json({ error: 'Failed to generate report.' });
  }
});

// Error handler for Multer / JSON issues
app.use((err: Error, _req: Request, res: Response, next: (e?: Error) => void) => {
  if (err && err.message?.includes('Only .csv')) {
    res.status(400).json({ error: err.message });
    return;
  }
  if (err && err.message?.includes('File too large')) {
    res.status(400).json({ error: 'Uploaded file exceeds the 5 MB limit.' });
    return;
  }
  next(err);
});

// ---------- Vite / Static Serving ----------
async function startServer() {
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ScholaGap server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
