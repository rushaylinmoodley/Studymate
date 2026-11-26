import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  claimAdminPasscode,
  createOrLoginGuestStudentSession,
  getAdminAuthStatus,
  loginAdmin,
  loginStudentAccount,
  registerStudentAccount,
  requireAdminAuth,
  requireStudentAuth,
  sanitizeStudentForClient,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  getCentralConfig,
  getPendingConfigChanges,
  proposeConfigChange,
  reviewConfigChange,
  updateGovernanceContacts,
} from './server/config.ts';
import { processUploadedStudyGuide } from './server/pdfPipeline.ts';
import { getPilotUsageSummary, runStudyMateAgent } from './server/agent.ts';
import {
  clearStudentProgress,
  deleteStudentGuideCompletely,
  eraseAllStudentData,
  readActivityLogs,
  readStudentGuides,
  readStudentOutputs,
  readStudentProgress,
  readStudentSession,
  updateStudentAccount,
  writeStudentSession,
} from './server/storage.ts';

const PORT = 3000;
const app = express();

app.use(express.json({ limit: '2mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

// --- Health Check ---
app.get('/api/health', (_req, res) => {
  const cfg = getCentralConfig();
  res.json({
    ok: true,
    service: 'StudyMate',
    modelName: cfg.modelName,
    modelDisplayName: cfg.modelDisplayName,
  });
});

// --- Student Authentication & POPIA Privacy Endpoints ---
app.post('/api/auth/register', (req, res) => {
  const schema = z.object({
    email: z.string().email(),
    fullName: z.string().min(1).max(80),
    password: z.string().min(6).max(120),
    popiaConsentAccepted: z.boolean(),
    progressOptIn: z.boolean().optional().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
    return;
  }
  try {
    const result = registerStudentAccount(parsed.data);
    res.json({
      token: result.token,
      student: sanitizeStudentForClient(result.student),
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
  }
});

app.post('/api/auth/login', (req, res) => {
  const schema = z.object({
    email: z.string().email(),
    password: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required.' });
    return;
  }
  try {
    const result = loginStudentAccount(parsed.data);
    res.json({
      token: result.token,
      student: sanitizeStudentForClient(result.student),
    });
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : 'Login failed.' });
  }
});

app.post('/api/auth/guest-student', (_req, res) => {
  const result = createOrLoginGuestStudentSession();
  res.json({
    token: result.token,
    student: sanitizeStudentForClient(result.student),
  });
});

app.get('/api/student/me', requireStudentAuth, (req: AuthenticatedRequest, res) => {
  const student = req.student!;
  const session = readStudentSession(student.studentId);
  const guides = readStudentGuides(student.studentId).map((g) => ({
    documentId: g.documentId,
    documentName: g.documentName,
    subject: g.subject,
    uploadedAt: g.uploadedAt,
    fileSizeBytes: g.fileSizeBytes,
    pageCount: g.pageCount,
    status: g.status,
    chapters: g.chapters,
    sectionCount: g.sections.length,
  }));
  const outputs = readStudentOutputs(student.studentId);
  const progress = student.progressOptIn ? readStudentProgress(student.studentId) : [];

  res.json({
    student: sanitizeStudentForClient(student),
    session,
    guides,
    outputs,
    progress,
  });
});

app.patch('/api/student/privacy', requireStudentAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    progressOptIn: z.boolean(),
    purgeRetainedProgress: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid privacy settings payload.' });
    return;
  }
  const studentId = req.student!.studentId;
  const updated = updateStudentAccount(studentId, (s) => ({
    ...s,
    progressOptIn: parsed.data.progressOptIn,
  }));
  if (!parsed.data.progressOptIn || parsed.data.purgeRetainedProgress) {
    clearStudentProgress(studentId);
  }
  res.json({
    student: sanitizeStudentForClient(updated),
    progress: updated.progressOptIn ? readStudentProgress(studentId) : [],
  });
});

app.delete('/api/student/account', requireStudentAuth, (req: AuthenticatedRequest, res) => {
  const studentId = req.student!.studentId;
  eraseAllStudentData(studentId);
  res.json({ ok: true, message: 'All student study guides, session records, and progress data have been erased.' });
});

// --- Study Guides (Student-Isolated, Read-Only Originals) ---
app.post('/api/guides/upload', requireStudentAuth, upload.single('file'), async (req: AuthenticatedRequest, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Please select a PDF study guide file to upload.' });
    return;
  }
  const subject = typeof req.body.subject === 'string' ? req.body.subject : 'General Studies';
  const result = await processUploadedStudyGuide({
    studentId: req.student!.studentId,
    originalName: req.file.originalname,
    subject,
    buffer: req.file.buffer,
  });

  if (!result.success) {
    res.status(422).json({
      status: result.status,
      error: result.message,
      attemptsUsed: result.attemptsUsed,
    });
    return;
  }

  const doc = result.document!;
  res.json({
    status: result.status,
    message: result.message,
    attemptsUsed: result.attemptsUsed,
    guide: {
      documentId: doc.documentId,
      documentName: doc.documentName,
      subject: doc.subject,
      uploadedAt: doc.uploadedAt,
      fileSizeBytes: doc.fileSizeBytes,
      pageCount: doc.pageCount,
      status: doc.status,
      chapters: doc.chapters,
      sectionCount: doc.sections.length,
    },
  });
});

app.post('/api/session/select-guide', requireStudentAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    documentId: z.string().min(1),
    currentRevisionTopic: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Document ID is required.' });
    return;
  }
  const studentId = req.student!.studentId;
  const guides = readStudentGuides(studentId);
  const target = guides.find((g) => g.documentId === parsed.data.documentId);
  if (!target) {
    res.status(404).json({ error: 'Study guide not found for your student account.' });
    return;
  }
  const session = readStudentSession(studentId);
  session.activeDocumentId = target.documentId;
  session.selectedSubject = target.subject;
  session.currentRevisionTopic = parsed.data.currentRevisionTopic ?? (target.chapters[0] || '');
  writeStudentSession(studentId, session);
  res.json({ session });
});

app.delete('/api/guides/:documentId', requireStudentAuth, (req: AuthenticatedRequest, res) => {
  const confirmHeader = req.headers['x-confirm-delete'];
  if (confirmHeader !== 'true') {
    res.status(400).json({
      error: 'Explicit student confirmation is required before permanently deleting a stored study guide.',
    });
    return;
  }
  const deleted = deleteStudentGuideCompletely(req.student!.studentId, req.params.documentId);
  if (!deleted) {
    res.status(404).json({ error: 'Study guide not found.' });
    return;
  }
  res.json({ ok: true, documentId: req.params.documentId });
});

// --- StudyMate Knowledge Agent Run (Steps 4–7) ---
app.post('/api/agent/run', requireStudentAuth, async (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    documentId: z.string().min(1),
    mode: z.enum(['ask', 'summarise', 'quiz', 'practice_exam', 'mark_answer']),
    question: z.string().max(4000).default(''),
    topic: z.string().max(200).optional(),
    formatPreference: z.string().max(120).optional(),
    studentAnswerToMark: z.string().max(8000).optional(),
    quizQuestionToMark: z.string().max(2000).optional(),
    maxScore: z.number().min(1).max(100).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid agent request.' });
    return;
  }

  const result = await runStudyMateAgent({
    studentId: req.student!.studentId,
    documentId: parsed.data.documentId,
    mode: parsed.data.mode,
    question: parsed.data.question,
    topic: parsed.data.topic,
    formatPreference: parsed.data.formatPreference,
    studentAnswerToMark: parsed.data.studentAnswerToMark,
    quizQuestionToMark: parsed.data.quizQuestionToMark,
    maxScore: parsed.data.maxScore,
  });

  res.json({
    interaction: result.interaction,
    handoff: result.handoff,
    budgetAlertTriggered: result.budgetAlertTriggered,
    session: readStudentSession(req.student!.studentId),
    outputs: readStudentOutputs(req.student!.studentId),
    progress: req.student!.progressOptIn ? readStudentProgress(req.student!.studentId) : [],
  });
});

// --- Public Governance Summary + Config Proposal ---
app.get('/api/governance/public', (_req, res) => {
  const config = getCentralConfig();
  const usage = getPilotUsageSummary();
  const adminStatus = getAdminAuthStatus();
  res.json({
    modelName: config.modelName,
    modelDisplayName: config.modelDisplayName,
    maxRetries: config.maxRetries,
    clientOwner: config.clientOwner,
    h9loopSupport: config.h9loopSupport,
    lastUpdatedAt: config.lastUpdatedAt,
    lastApprovedBy: config.lastApprovedBy,
    usage,
    adminStatus,
  });
});

// --- Project Administrator Auth & Approval Routes ---
app.post('/api/admin/claim', (req, res) => {
  const schema = z.object({ passcode: z.string().min(8).max(128) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Administrator passcode must be at least 8 characters.' });
    return;
  }
  try {
    const result = claimAdminPasscode(parsed.data.passcode);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Claim failed.' });
  }
});

app.post('/api/admin/login', (req, res) => {
  const schema = z.object({ passcode: z.string().min(1).max(128) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Administrator passcode is required.' });
    return;
  }
  try {
    const result = loginAdmin(parsed.data.passcode);
    res.json(result);
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : 'Authentication failed.' });
  }
});

app.get('/api/admin/overview', requireAdminAuth, (_req, res) => {
  res.json({
    config: getCentralConfig(),
    pendingChanges: getPendingConfigChanges(),
    activityLogs: readActivityLogs().slice(0, 100),
    usage: getPilotUsageSummary(),
  });
});

app.post('/api/admin/propose-config', requireAdminAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    proposedModelName: z.enum(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']),
    proposedSystemPrompt: z.string().min(40).max(8000),
    reason: z.string().min(3).max(400),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid proposal.' });
    return;
  }
  const change = proposeConfigChange({
    requestedBy: req.adminSubject || 'Configuration Editor',
    proposedModelName: parsed.data.proposedModelName,
    proposedSystemPrompt: parsed.data.proposedSystemPrompt,
    reason: parsed.data.reason,
  });
  res.json({ change, pendingChanges: getPendingConfigChanges() });
});

app.post('/api/admin/review-config', requireAdminAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    changeId: z.string().min(1),
    decision: z.enum(['APPROVED', 'REJECTED']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid review decision.' });
    return;
  }
  try {
    const result = reviewConfigChange({
      changeId: parsed.data.changeId,
      decision: parsed.data.decision,
      reviewedBy: req.adminSubject || 'Project Administrator',
    });
    res.json({
      ...result,
      pendingChanges: getPendingConfigChanges(),
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Review failed.' });
  }
});

app.patch('/api/admin/contacts', requireAdminAuth, (req, res) => {
  const schema = z.object({
    clientOwner: z.string().max(160).optional(),
    h9loopSupport: z.string().max(160).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid contact details.' });
    return;
  }
  const config = updateGovernanceContacts(parsed.data);
  res.json({ config });
});

// --- Vite Dev / Static Production Setup ---
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StudyMate server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
