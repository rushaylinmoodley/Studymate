import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import {
  findStudentByEmail,
  findStudentById,
  readAdminCredential,
  readAllStudents,
  writeAdminCredential,
  writeAllStudents,
} from './storage.ts';
import type { StudentAccount } from './types.ts';

const EPHEMERAL_SIGNING_KEY = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env.SESSION_SECRET?.trim() || EPHEMERAL_SIGNING_KEY;
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

interface TokenPayload {
  sub: string;
  role: 'student' | 'admin';
  exp: number;
}

export function signToken(sub: string, role: 'student' | 'admin', ttlMs = 1000 * 60 * 60 * 12): string {
  const payload: TokenPayload = {
    sub,
    role,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(encoded)
      .digest('base64url');
    const a = Buffer.from(sig, 'utf-8');
    const b = Buffer.from(expectedSig, 'utf-8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as TokenPayload;
    if (!payload.sub || !payload.role || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  student?: StudentAccount;
  adminSubject?: string;
}

export function requireStudentAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Student authentication required.' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'student') {
    res.status(401).json({ error: 'Invalid or expired student session.' });
    return;
  }
  const student = findStudentById(payload.sub);
  if (!student) {
    res.status(401).json({ error: 'Student account no longer exists.' });
    return;
  }
  req.student = student;
  next();
}

export function requireAdminAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Project Administrator authentication required.' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'admin') {
    res.status(403).json({ error: 'Project Administrator privileges required.' });
    return;
  }
  req.adminSubject = payload.sub;
  next();
}

export function registerStudentAccount(params: {
  email: string;
  fullName: string;
  password: string;
  popiaConsentAccepted: boolean;
  progressOptIn: boolean;
}): { student: StudentAccount; token: string } {
  const email = params.email.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    throw new Error('Please enter a valid student email address.');
  }
  if (params.password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }
  if (!params.popiaConsentAccepted) {
    throw new Error('POPIA processing acknowledgement is required to create a student account.');
  }
  if (findStudentByEmail(email)) {
    throw new Error('A student account with this email already exists.');
  }

  const { hash, salt } = hashPassword(params.password);
  const student: StudentAccount = {
    studentId: `STU-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    email,
    fullName: params.fullName.trim() || 'Student',
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: new Date().toISOString(),
    popiaConsentAccepted: true,
    popiaConsentTimestamp: new Date().toISOString(),
    progressOptIn: Boolean(params.progressOptIn),
  };

  const students = readAllStudents();
  students.push(student);
  writeAllStudents(students);

  const token = signToken(student.studentId, 'student');
  return { student, token };
}

export function loginStudentAccount(params: {
  email: string;
  password: string;
}): { student: StudentAccount; token: string } {
  const existing = findStudentByEmail(params.email);
  if (!existing) {
    throw new Error('Invalid email or password.');
  }
  if (!verifyPassword(params.password, existing.passwordHash, existing.passwordSalt)) {
    throw new Error('Invalid email or password.');
  }
  const token = signToken(existing.studentId, 'student');
  return { student: existing, token };
}

export function createOrLoginGuestStudentSession(): { student: StudentAccount; token: string } {
  // Creates an isolated per-browser/session demo student account so students never share guides (R13).
  const uniqueCode = crypto.randomUUID().slice(0, 8).toUpperCase();
  const { hash, salt } = hashPassword(crypto.randomBytes(16).toString('hex'));
  const student: StudentAccount = {
    studentId: `STU-${uniqueCode}`,
    email: `student.${uniqueCode.toLowerCase()}@studymate.local`,
    fullName: `Student ${uniqueCode}`,
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: new Date().toISOString(),
    popiaConsentAccepted: true,
    popiaConsentTimestamp: new Date().toISOString(),
    progressOptIn: false, // Default: long-term progress NOT retained unless opted in
  };
  const students = readAllStudents();
  students.push(student);
  writeAllStudents(students);
  const token = signToken(student.studentId, 'student');
  return { student, token };
}

export function getAdminAuthStatus(): {
  hasEnvPasscode: boolean;
  isClaimed: boolean;
  needsClaim: boolean;
} {
  const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE?.trim());
  const stored = readAdminCredential();
  const isClaimed = Boolean(stored);
  return {
    hasEnvPasscode,
    isClaimed,
    needsClaim: !hasEnvPasscode && !isClaimed,
  };
}

export function claimAdminPasscode(passcode: string): { token: string } {
  if (process.env.ADMIN_PASSCODE?.trim()) {
    throw new Error('Admin passcode is managed by environment secrets.');
  }
  if (readAdminCredential()) {
    throw new Error('Admin passcode has already been claimed.');
  }
  if (passcode.trim().length < 8) {
    throw new Error('Admin passcode must be at least 8 characters.');
  }
  const { hash, salt } = hashPassword(passcode.trim());
  writeAdminCredential({
    passcodeHash: hash,
    passcodeSalt: salt,
    claimedAt: new Date().toISOString(),
  });
  return { token: signToken('Project-Administrator', 'admin') };
}

export function loginAdmin(passcode: string): { token: string } {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    const a = Buffer.from(passcode.trim(), 'utf-8');
    const b = Buffer.from(envPass, 'utf-8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new Error('Invalid administrator passcode.');
    }
    return { token: signToken('Project-Administrator', 'admin') };
  }

  const stored = readAdminCredential();
  if (!stored) {
    throw new Error('Administrator access has not been claimed yet.');
  }
  if (!verifyPassword(passcode.trim(), stored.passcodeHash, stored.passcodeSalt)) {
    throw new Error('Invalid administrator passcode.');
  }
  return { token: signToken('Project-Administrator', 'admin') };
}

export function sanitizeStudentForClient(student: StudentAccount) {
  return {
    studentId: student.studentId,
    email: student.email,
    fullName: student.fullName,
    createdAt: student.createdAt,
    popiaConsentAccepted: student.popiaConsentAccepted,
    popiaConsentTimestamp: student.popiaConsentTimestamp,
    progressOptIn: student.progressOptIn,
  };
}
