import fs from 'fs';
import path from 'path';
import type {
  ActivityRecord,
  GeneratedOutput,
  ProgressEntry,
  StudentAccount,
  StudyGuideDocument,
  StudySessionState,
} from './types.ts';

const DATA_ROOT = path.resolve(process.cwd(), 'data');
const STUDENTS_FILE = path.join(DATA_ROOT, 'students.json');
const ADMIN_AUTH_FILE = path.join(DATA_ROOT, 'admin_auth.json');
const ACTIVITY_LOGS_FILE = path.join(DATA_ROOT, 'activity_logs.json');
const STUDENTS_DIR = path.join(DATA_ROOT, 'students');

function ensureRoot(): void {
  if (!fs.existsSync(DATA_ROOT)) fs.mkdirSync(DATA_ROOT, { recursive: true });
  if (!fs.existsSync(STUDENTS_DIR)) fs.mkdirSync(STUDENTS_DIR, { recursive: true });
}

function sanitizeId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned || cleaned !== rawId) {
    throw new Error('Invalid identifier format.');
  }
  return cleaned;
}

export function getStudentDir(studentId: string): string {
  ensureRoot();
  const safeId = sanitizeId(studentId);
  const resolved = path.resolve(STUDENTS_DIR, safeId);
  if (!resolved.startsWith(STUDENTS_DIR + path.sep)) {
    throw new Error('Access path boundary violation.');
  }
  if (!fs.existsSync(resolved)) {
    fs.mkdirSync(resolved, { recursive: true });
  }
  const pdfDir = path.join(resolved, 'pdfs');
  if (!fs.existsSync(pdfDir)) {
    fs.mkdirSync(pdfDir, { recursive: true });
  }
  return resolved;
}

export function getStudentPdfPath(studentId: string, documentId: string): string {
  const studentDir = getStudentDir(studentId);
  const safeDocId = sanitizeId(documentId);
  const pdfDir = path.resolve(studentDir, 'pdfs');
  const target = path.resolve(pdfDir, `${safeDocId}.pdf`);
  if (!target.startsWith(pdfDir + path.sep)) {
    throw new Error('PDF path boundary violation.');
  }
  return target;
}

// --- Students Store ---
export function readAllStudents(): StudentAccount[] {
  ensureRoot();
  if (!fs.existsSync(STUDENTS_FILE)) return [];
  try {
    return JSON.parse(fs.readFileSync(STUDENTS_FILE, 'utf-8')) as StudentAccount[];
  } catch {
    return [];
  }
}

export function writeAllStudents(students: StudentAccount[]): void {
  ensureRoot();
  fs.writeFileSync(STUDENTS_FILE, JSON.stringify(students, null, 2), 'utf-8');
}

export function findStudentById(studentId: string): StudentAccount | undefined {
  return readAllStudents().find((s) => s.studentId === studentId);
}

export function findStudentByEmail(email: string): StudentAccount | undefined {
  const normalized = email.trim().toLowerCase();
  return readAllStudents().find((s) => s.email.toLowerCase() === normalized);
}

export function updateStudentAccount(
  studentId: string,
  updater: (s: StudentAccount) => StudentAccount
): StudentAccount {
  const students = readAllStudents();
  const idx = students.findIndex((s) => s.studentId === studentId);
  if (idx === -1) throw new Error('Student account not found.');
  const updated = updater(students[idx]);
  students[idx] = updated;
  writeAllStudents(students);
  return updated;
}

// --- Admin Claim Hash Store ---
export interface AdminCredentialStore {
  passcodeHash: string;
  passcodeSalt: string;
  claimedAt: string;
}

export function readAdminCredential(): AdminCredentialStore | null {
  ensureRoot();
  if (!fs.existsSync(ADMIN_AUTH_FILE)) return null;
  try {
    return JSON.parse(fs.readFileSync(ADMIN_AUTH_FILE, 'utf-8')) as AdminCredentialStore;
  } catch {
    return null;
  }
}

export function writeAdminCredential(cred: AdminCredentialStore): void {
  ensureRoot();
  fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(cred, null, 2), 'utf-8');
}

// --- Study Guides Store (Student-Isolated) ---
export function readStudentGuides(studentId: string): StudyGuideDocument[] {
  const dir = getStudentDir(studentId);
  const file = path.join(dir, 'guides.json');
  if (!fs.existsSync(file)) return [];
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8')) as StudyGuideDocument[];
  } catch {
    return [];
  }
}

export function writeStudentGuides(studentId: string, guides: StudyGuideDocument[]): void {
  const dir = getStudentDir(studentId);
  const file = path.join(dir, 'guides.json');
  fs.writeFileSync(file, JSON.stringify(guides, null, 2), 'utf-8');
}

export function getStudentGuideById(
  studentId: string,
  documentId: string
): StudyGuideDocument | undefined {
  return readStudentGuides(studentId).find((g) => g.documentId === documentId);
}

export function deleteStudentGuideCompletely(studentId: string, documentId: string): boolean {
  const guides = readStudentGuides(studentId);
  const target = guides.find((g) => g.documentId === documentId);
  if (!target) return false;

  // Delete immutable PDF file
  const pdfPath = getStudentPdfPath(studentId, documentId);
  if (fs.existsSync(pdfPath)) {
    try {
      fs.chmodSync(pdfPath, 0o600);
    } catch {
      // ignore chmod errors
    }
    fs.unlinkSync(pdfPath);
  }

  // Delete from knowledge base
  writeStudentGuides(
    studentId,
    guides.filter((g) => g.documentId !== documentId)
  );

  // Delete associated generated outputs
  const outputs = readStudentOutputs(studentId);
  writeStudentOutputs(
    studentId,
    outputs.filter((o) => o.documentId !== documentId)
  );

  // Clean session active document reference if it pointed to deleted guide
  const session = readStudentSession(studentId);
  if (session.activeDocumentId === documentId) {
    session.activeDocumentId = null;
    session.currentRevisionTopic = '';
    writeStudentSession(studentId, session);
  }

  return true;
}

// --- Generated Outputs Store (Separate from Original PDFs per R12) ---
export function readStudentOutputs(studentId: string): GeneratedOutput[] {
  const dir = getStudentDir(studentId);
  const file = path.join(dir, 'outputs.json');
  if (!fs.existsSync(file)) return [];
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8')) as GeneratedOutput[];
  } catch {
    return [];
  }
}

export function writeStudentOutputs(studentId: string, outputs: GeneratedOutput[]): void {
  const dir = getStudentDir(studentId);
  const file = path.join(dir, 'outputs.json');
  fs.writeFileSync(file, JSON.stringify(outputs, null, 2), 'utf-8');
}

export function appendStudentOutput(studentId: string, output: GeneratedOutput): void {
  const existing = readStudentOutputs(studentId);
  existing.unshift(output);
  writeStudentOutputs(studentId, existing);
}

// --- Session Memory Store (30-day question retention) ---
export function readStudentSession(studentId: string): StudySessionState {
  const dir = getStudentDir(studentId);
  const file = path.join(dir, 'session.json');
  const defaultSession: StudySessionState = {
    studentId,
    activeDocumentId: null,
    selectedSubject: '',
    currentRevisionTopic: '',
    askedQuizQuestions: [],
    recentInteractions: [],
    previousMarkingFeedback: [],
  };
  if (!fs.existsSync(file)) return defaultSession;
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as StudySessionState;
    const now = Date.now();
    // Enforce 30-day default retention purge on expired questions
    const validInteractions = (parsed.recentInteractions || []).filter(
      (i) => new Date(i.expiresAt).getTime() > now
    );
    return {
      ...defaultSession,
      ...parsed,
      recentInteractions: validInteractions,
    };
  } catch {
    return defaultSession;
  }
}

export function writeStudentSession(studentId: string, session: StudySessionState): void {
  const dir = getStudentDir(studentId);
  const file = path.join(dir, 'session.json');
  fs.writeFileSync(file, JSON.stringify(session, null, 2), 'utf-8');
}

// --- Long-Term Progress Store (Opt-In Only!) ---
export function readStudentProgress(studentId: string): ProgressEntry[] {
  const dir = getStudentDir(studentId);
  const file = path.join(dir, 'progress.json');
  if (!fs.existsSync(file)) return [];
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8')) as ProgressEntry[];
  } catch {
    return [];
  }
}

export function appendStudentProgress(studentId: string, entry: ProgressEntry): void {
  const student = findStudentById(studentId);
  if (!student || !student.progressOptIn) {
    // Long-term student progress is NOT retained unless explicitly opted in.
    return;
  }
  const dir = getStudentDir(studentId);
  const file = path.join(dir, 'progress.json');
  const existing = readStudentProgress(studentId);
  existing.unshift(entry);
  fs.writeFileSync(file, JSON.stringify(existing, null, 2), 'utf-8');
}

export function clearStudentProgress(studentId: string): void {
  const dir = getStudentDir(studentId);
  const file = path.join(dir, 'progress.json');
  if (fs.existsSync(file)) {
    fs.unlinkSync(file);
  }
}

export function eraseAllStudentData(studentId: string): void {
  const dir = getStudentDir(studentId);
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const students = readAllStudents().filter((s) => s.studentId !== studentId);
  writeAllStudents(students);
}

// --- Activity Logs Store (12-month retention, PII-minimized) ---
export function readActivityLogs(): ActivityRecord[] {
  ensureRoot();
  if (!fs.existsSync(ACTIVITY_LOGS_FILE)) return [];
  try {
    const records = JSON.parse(fs.readFileSync(ACTIVITY_LOGS_FILE, 'utf-8')) as ActivityRecord[];
    const now = Date.now();
    return records.filter((r) => new Date(r.retentionExpiresAt).getTime() > now);
  } catch {
    return [];
  }
}

export function appendActivityLog(record: ActivityRecord): void {
  ensureRoot();
  const logs = readActivityLogs();
  logs.unshift(record);
  fs.writeFileSync(ACTIVITY_LOGS_FILE, JSON.stringify(logs.slice(0, 2000), null, 2), 'utf-8');
}
