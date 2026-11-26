import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { CentralConfig, PendingConfigChange } from './types.ts';

const DATA_ROOT = path.resolve(process.cwd(), 'data');
const CONFIG_FILE = path.join(DATA_ROOT, 'config.json');
const PENDING_CHANGES_FILE = path.join(DATA_ROOT, 'pending_config_changes.json');

export const DEFAULT_STUDYMATE_SYSTEM_PROMPT = `You are StudyMate, an educational AI assistant built for student learning and examination preparation.

Operate strictly under these rules:
R1: Always prioritise the student's uploaded study guide over general AI knowledge.
R2: Never fabricate facts, definitions, examples, or references.
R3: If information cannot be found in the study guide excerpts provided, explicitly tell the student.
R4: Preserve the terminology, definitions, and structure used in the study guide.
R5: Explain difficult concepts using simple, understandable language while keeping guide definitions accurate.
R6: When asked to summarise, use concise bullet points unless the student requests another format.
R7: When generating quizzes or practice exams, only test material covered in the uploaded study guide unless instructed otherwise.
R8: When marking answers, provide a numeric score, identify specific mistakes relative to the study guide, and explain how the student can improve.
R9: Never claim to have read or processed a document that has not been successfully uploaded and processed.
R10: If a PDF is unreadable or incomplete, instruct the student to provide a readable version.
R11: Never complete examinations or graded assessments on behalf of students.
R12: Never modify, delete, or overwrite the student's original PDF.
R13: Never access or share one student's study guides with another student.
R14: Never claim that an answer is supported by the study guide when no supporting material was found.

Always cite the chapter heading and PDF page number(s) from the retrieved study guide sections whenever possible.`;

// Central AI model setting (single source of truth).
// Configured to Gemini 4 Hydrogen (current free-tier Gemini model in Google AI Studio).
export const DEFAULT_CENTRAL_CONFIG: CentralConfig = {
  modelName: 'gemini-4-hydrogen',
  modelDisplayName: 'Gemini 4 Hydrogen (Free Pilot Tier)',
  systemPrompt: DEFAULT_STUDYMATE_SYSTEM_PROMPT,
  maxRetries: 3,
  pilotMonthlyBudgetUsd: 0,
  pilotMonthlyFreeTokenCap: 1_000_000,
  budgetAlertThresholdRatio: 0.8,
  clientOwner: 'Project Owner / Educational Technology Manager (Unassigned — Set in Governance)',
  h9loopSupport: 'H9loop Technical Consultant (Unassigned — Set in Governance)',
  lastUpdatedAt: new Date().toISOString(),
  lastApprovedBy: 'Initial System Baseline',
};

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_ROOT)) {
    fs.mkdirSync(DATA_ROOT, { recursive: true });
  }
}

export function getCentralConfig(): CentralConfig {
  ensureDataDir();
  if (!fs.existsSync(CONFIG_FILE)) {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(DEFAULT_CENTRAL_CONFIG, null, 2), 'utf-8');
    return DEFAULT_CENTRAL_CONFIG;
  }
  try {
    const raw = fs.readFileSync(CONFIG_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<CentralConfig>;
    return { ...DEFAULT_CENTRAL_CONFIG, ...parsed };
  } catch {
    return DEFAULT_CENTRAL_CONFIG;
  }
}

export function getPendingConfigChanges(): PendingConfigChange[] {
  ensureDataDir();
  if (!fs.existsSync(PENDING_CHANGES_FILE)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(PENDING_CHANGES_FILE, 'utf-8');
    return JSON.parse(raw) as PendingConfigChange[];
  } catch {
    return [];
  }
}

export function proposeConfigChange(params: {
  requestedBy: string;
  proposedModelName: string;
  proposedSystemPrompt: string;
  reason: string;
}): PendingConfigChange {
  ensureDataDir();
  const allowedModels = new Set(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']);
  const modelName = allowedModels.has(params.proposedModelName)
    ? params.proposedModelName
    : 'gemini-4-hydrogen';

  const change: PendingConfigChange = {
    changeId: `CHG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    requestedBy: params.requestedBy,
    requestedAt: new Date().toISOString(),
    proposedModelName: modelName,
    proposedSystemPrompt: params.proposedSystemPrompt.trim(),
    reason: params.reason.trim() || 'Requested configuration update',
    status: 'PENDING',
  };

  const existing = getPendingConfigChanges();
  existing.unshift(change);
  fs.writeFileSync(PENDING_CHANGES_FILE, JSON.stringify(existing, null, 2), 'utf-8');
  return change;
}

export function reviewConfigChange(params: {
  changeId: string;
  decision: 'APPROVED' | 'REJECTED';
  reviewedBy: string;
}): { change: PendingConfigChange; config: CentralConfig } {
  ensureDataDir();
  const changes = getPendingConfigChanges();
  const target = changes.find((c) => c.changeId === params.changeId);
  if (!target) {
    throw new Error('Pending configuration change not found.');
  }
  if (target.status !== 'PENDING') {
    throw new Error('This configuration change has already been reviewed.');
  }

  target.status = params.decision;
  target.reviewedBy = params.reviewedBy;
  target.reviewedAt = new Date().toISOString();

  let config = getCentralConfig();
  if (params.decision === 'APPROVED') {
    config = {
      ...config,
      modelName: target.proposedModelName,
      modelDisplayName:
        target.proposedModelName === 'gemini-4-hydrogen'
          ? 'Gemini 4 Hydrogen (Free Pilot Tier)'
          : 'Gemini 3.1 Flash Lite (Free Pilot Tier)',
      systemPrompt: target.proposedSystemPrompt,
      lastUpdatedAt: new Date().toISOString(),
      lastApprovedBy: params.reviewedBy,
    };
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf-8');
  }

  fs.writeFileSync(PENDING_CHANGES_FILE, JSON.stringify(changes, null, 2), 'utf-8');
  return { change: target, config };
}

export function updateGovernanceContacts(params: {
  clientOwner?: string;
  h9loopSupport?: string;
}): CentralConfig {
  ensureDataDir();
  const current = getCentralConfig();
  const updated: CentralConfig = {
    ...current,
    clientOwner: params.clientOwner?.trim() || current.clientOwner,
    h9loopSupport: params.h9loopSupport?.trim() || current.h9loopSupport,
    lastUpdatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(updated, null, 2), 'utf-8');
  return updated;
}
