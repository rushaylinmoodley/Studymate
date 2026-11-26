import type {
  ActivityRecord,
  AgentActionMode,
  AgentHandoffPayload,
  CentralConfig,
  GeneratedOutput,
  GuideSummary,
  PendingConfigChange,
  PilotUsageSummary,
  ProgressEntry,
  StudentInteractionRecord,
  StudentProfile,
  StudySessionState,
  SystemStatus,
} from './types';

async function requestJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`;
    const err = new Error(errMsg) as Error & { statusWord?: SystemStatus };
    if (data?.status) err.statusWord = data.status as SystemStatus;
    throw err;
  }
  return data as T;
}

export function authHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
  };
}

export async function registerStudent(payload: {
  email: string;
  fullName: string;
  password: string;
  popiaConsentAccepted: boolean;
  progressOptIn: boolean;
}) {
  return requestJson<{ token: string; student: StudentProfile }>('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function loginStudent(payload: { email: string; password: string }) {
  return requestJson<{ token: string; student: StudentProfile }>('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function startGuestStudentSession() {
  return requestJson<{ token: string; student: StudentProfile }>('/api/auth/guest-student', {
    method: 'POST',
  });
}

export async function fetchStudentWorkspace(token: string) {
  return requestJson<{
    student: StudentProfile;
    session: StudySessionState;
    guides: GuideSummary[];
    outputs: GeneratedOutput[];
    progress: ProgressEntry[];
  }>('/api/student/me', {
    headers: authHeaders(token),
  });
}

export async function updatePrivacySettings(
  token: string,
  payload: { progressOptIn: boolean; purgeRetainedProgress?: boolean }
) {
  return requestJson<{ student: StudentProfile; progress: ProgressEntry[] }>(
    '/api/student/privacy',
    {
      method: 'PATCH',
      headers: {
        ...authHeaders(token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteAllStudentAccountData(token: string) {
  return requestJson<{ ok: boolean; message: string }>('/api/student/account', {
    method: 'DELETE',
    headers: authHeaders(token),
  });
}

export async function uploadStudyGuide(token: string, file: File, subject: string) {
  const form = new FormData();
  form.append('file', file);
  form.append('subject', subject);
  return requestJson<{
    status: SystemStatus;
    message: string;
    attemptsUsed: number;
    guide: GuideSummary;
  }>('/api/guides/upload', {
    method: 'POST',
    headers: authHeaders(token),
    body: form,
  });
}

export async function selectStudyGuide(
  token: string,
  documentId: string,
  currentRevisionTopic?: string
) {
  return requestJson<{ session: StudySessionState }>('/api/session/select-guide', {
    method: 'POST',
    headers: {
      ...authHeaders(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ documentId, currentRevisionTopic }),
  });
}

export async function deleteStudyGuide(token: string, documentId: string) {
  return requestJson<{ ok: boolean; documentId: string }>(`/api/guides/${documentId}`, {
    method: 'DELETE',
    headers: {
      ...authHeaders(token),
      'X-Confirm-Delete': 'true',
    },
  });
}

export async function runAgentAction(
  token: string,
  payload: {
    documentId: string;
    mode: AgentActionMode;
    question: string;
    topic?: string;
    formatPreference?: string;
    studentAnswerToMark?: string;
    quizQuestionToMark?: string;
    maxScore?: number;
  }
) {
  return requestJson<{
    interaction: StudentInteractionRecord;
    handoff: AgentHandoffPayload;
    budgetAlertTriggered: boolean;
    session: StudySessionState;
    outputs: GeneratedOutput[];
    progress: ProgressEntry[];
  }>('/api/agent/run', {
    method: 'POST',
    headers: {
      ...authHeaders(token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

export async function fetchPublicGovernance() {
  return requestJson<{
    modelName: string;
    modelDisplayName: string;
    maxRetries: number;
    clientOwner: string;
    h9loopSupport: string;
    lastUpdatedAt: string;
    lastApprovedBy: string;
    usage: PilotUsageSummary;
    adminStatus: {
      hasEnvPasscode: boolean;
      isClaimed: boolean;
      needsClaim: boolean;
    };
  }>('/api/governance/public');
}

export async function claimAdminPasscodeApi(passcode: string) {
  return requestJson<{ token: string }>('/api/admin/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
}

export async function loginAdminApi(passcode: string) {
  return requestJson<{ token: string }>('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
}

export async function fetchAdminOverview(adminToken: string) {
  return requestJson<{
    config: CentralConfig;
    pendingChanges: PendingConfigChange[];
    activityLogs: ActivityRecord[];
    usage: PilotUsageSummary;
  }>('/api/admin/overview', {
    headers: authHeaders(adminToken),
  });
}

export async function proposeConfigChangeApi(
  adminToken: string,
  payload: {
    proposedModelName: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';
    proposedSystemPrompt: string;
    reason: string;
  }
) {
  return requestJson<{ change: PendingConfigChange; pendingChanges: PendingConfigChange[] }>(
    '/api/admin/propose-config',
    {
      method: 'POST',
      headers: {
        ...authHeaders(adminToken),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );
}

export async function reviewConfigChangeApi(
  adminToken: string,
  payload: { changeId: string; decision: 'APPROVED' | 'REJECTED' }
) {
  return requestJson<{
    change: PendingConfigChange;
    config: CentralConfig;
    pendingChanges: PendingConfigChange[];
  }>('/api/admin/review-config', {
    method: 'POST',
    headers: {
      ...authHeaders(adminToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

export async function updateGovernanceContactsApi(
  adminToken: string,
  payload: { clientOwner?: string; h9loopSupport?: string }
) {
  return requestJson<{ config: CentralConfig }>('/api/admin/contacts', {
    method: 'PATCH',
    headers: {
      ...authHeaders(adminToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}
