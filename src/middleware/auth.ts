import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { faculty, students, users, type UserRole } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/security.ts';

export interface AuthenticatedUser {
  id: number;
  username: string;
  email: string;
  fullName: string;
  role: UserRole;
  studentId: string | null;
  facultyId: string | null;
  department: string | null;
  authProvider: 'google' | 'password';
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
}

const OWNER_ADMIN_EMAIL = 'thatchana815@gmail.com';

async function syncFirebaseUserToDb(
  uid: string,
  email: string,
  displayName: string | undefined,
): Promise<AuthenticatedUser> {
  const cleanEmail = email.toLowerCase().trim();
  const existing = await db.select().from(users).where(eq(users.firebaseUid, uid)).limit(1);

  if (existing.length > 0) {
    const u = existing[0];
    if (u.email !== cleanEmail && cleanEmail) {
      await db.update(users).set({ email: cleanEmail }).where(eq(users.id, u.id));
    }
    return {
      id: u.id,
      username: u.username,
      email: u.email,
      fullName: u.fullName,
      role: u.role,
      studentId: u.studentId,
      facultyId: u.facultyId,
      department: u.department,
      authProvider: 'google',
    };
  }

  // Check if an existing user matches this email (pre-created by Admin/Student/Faculty).
  const byEmail = await db.select().from(users).where(eq(users.email, cleanEmail)).limit(1);
  if (byEmail.length > 0) {
    const u = byEmail[0];
    await db.update(users).set({ firebaseUid: uid }).where(eq(users.id, u.id));
    return {
      id: u.id,
      username: u.username,
      email: u.email,
      fullName: u.fullName,
      role: u.role,
      studentId: u.studentId,
      facultyId: u.facultyId,
      department: u.department,
      authProvider: 'google',
    };
  }

  // Match against students or faculty directory by email if available.
  const allUsersCount = (await db.select({ id: users.id }).from(users)).length;
  let assignedRole: UserRole = 'student';
  let linkedStudentId: string | null = null;
  let linkedFacultyId: string | null = null;
  let department: string | null = null;
  let fullName = displayName?.trim() || cleanEmail.split('@')[0] || 'Campus User';

  if (cleanEmail === OWNER_ADMIN_EMAIL || allUsersCount === 0) {
    assignedRole = 'admin';
    department = 'Administration';
  } else {
    const matchedFaculty = await db
      .select()
      .from(faculty)
      .where(eq(faculty.email, cleanEmail))
      .limit(1);
    if (matchedFaculty.length > 0) {
      assignedRole = 'faculty';
      linkedFacultyId = matchedFaculty[0].facultyId;
      department = matchedFaculty[0].department;
      fullName = matchedFaculty[0].facultyName;
    } else {
      const matchedStudent = await db
        .select()
        .from(students)
        .where(eq(students.email, cleanEmail))
        .limit(1);
      if (matchedStudent.length > 0) {
        assignedRole = 'student';
        linkedStudentId = matchedStudent[0].studentId;
        department = matchedStudent[0].department;
        fullName = matchedStudent[0].studentName;
      }
    }
  }

  const baseUsername = (cleanEmail.split('@')[0] || `user_${uid.slice(0, 6)}`)
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .toLowerCase();
  const uniqueUsername = `${baseUsername}_${uid.slice(0, 4).toLowerCase()}`;

  const [created] = await db
    .insert(users)
    .values({
      username: uniqueUsername,
      firebaseUid: uid,
      email: cleanEmail,
      fullName,
      role: assignedRole,
      studentId: linkedStudentId,
      facultyId: linkedFacultyId,
      department,
      isDemoData: false,
    })
    .onConflictDoUpdate({
      target: users.firebaseUid,
      set: { email: cleanEmail },
    })
    .returning();

  return {
    id: created.id,
    username: created.username,
    email: created.email,
    fullName: created.fullName,
    role: created.role,
    studentId: created.studentId,
    facultyId: created.facultyId,
    department: created.department,
    authProvider: 'google',
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Empty authorization token.' });
    return;
  }

  // First check HMAC-signed role session tokens (issued by /api/auth/login).
  if (token.startsWith('sg.')) {
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    try {
      const [dbUser] = await db
        .select()
        .from(users)
        .where(eq(users.id, payload.userId))
        .limit(1);
      if (!dbUser) {
        res.status(401).json({ error: 'Account no longer exists.' });
        return;
      }
      req.authUser = {
        id: dbUser.id,
        username: dbUser.username,
        email: dbUser.email,
        fullName: dbUser.fullName,
        role: dbUser.role,
        studentId: dbUser.studentId,
        facultyId: dbUser.facultyId,
        department: dbUser.department,
        authProvider: 'password',
      };
      next();
      return;
    } catch (error) {
      console.error('Database error while verifying session:', error);
      res.status(500).json({ error: 'Unable to verify session. Please try again.' });
      return;
    }
  }

  // Otherwise verify cryptographic Firebase Auth ID token.
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email ?? `${decoded.uid}@campus.local`;
    req.authUser = await syncFirebaseUserToDb(decoded.uid, email, decoded.name);
    next();
  } catch (error) {
    console.error('Firebase token verification error:', error);
    res.status(401).json({ error: 'Invalid sign-in token. Please sign in again.' });
  }
};

export const requireRole = (...allowedRoles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({
        error: `Access denied. This action requires ${allowedRoles.join(' or ')} privileges.`,
      });
      return;
    }
    next();
  };
};
