export type SystemStatus = 'WAITING' | 'PROCESSING' | 'DONE' | 'NEEDS HUMAN' | 'ERROR';

export type AgentActionMode =
  | 'ask'
  | 'summarise'
  | 'quiz'
  | 'practice_exam'
  | 'mark_answer';

export interface StudentProfile {
  studentId: string;
  email: string;
  fullName: string;
  createdAt: string;
  popiaConsentAccepted: boolean;
  popiaConsentTimestamp: string | null;
  progressOptIn: boolean;
}

export interface GuideSummary {
  documentId: string;
  documentName: string;
  subject: string;
  uploadedAt: string;
  fileSizeBytes: number;
  pageCount: number;
  status: SystemStatus;
  chapters: string[];
  sectionCount: number;
}

export interface CitationRef {
  chapterHeading: string;
  pageNumber: number;
  excerpt?: string;
}

export interface AgentHandoffPayload {
  student_id: string;
  document_id: string;
  document_name: string;
  extracted_text: string;
  chapter_heading: string;
  page_number: number;
  student_question: string;
  retrieved_content: string;
  generated_answer: string;
  session_status: SystemStatus;
}

export interface QuizQuestionItem {
  id: string;
  type: 'mcq' | 'short_answer';
  question: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
  chapterHeading: string;
  pageNumber: number;
}

export interface PracticeExamSection {
  sectionName: string;
  questions: Array<{
    id: string;
    type: 'mcq' | 'short_answer' | 'essay';
    question: string;
    marks: number;
    options?: string[];
    modelAnswerKey: string;
    chapterHeading: string;
    pageNumber: number;
  }>;
}

export interface PracticeExamData {
  title: string;
  instructions: string;
  totalMarks: number;
  durationMinutes: number;
  sections: PracticeExamSection[];
}

export interface MarkingFeedbackData {
  score: number;
  maxScore: number;
  percentage: number;
  verdict: string;
  mistakesIdentified: string[];
  improvements: string[];
  guideReferences: CitationRef[];
}

export interface StudentInteractionRecord {
  id: string;
  timestamp: string;
  expiresAt: string;
  mode: AgentActionMode;
  documentId: string;
  documentName: string;
  question: string;
  answer: string;
  status: SystemStatus;
  citations: CitationRef[];
  handoff: AgentHandoffPayload;
  structuredData?: QuizQuestionItem[] | PracticeExamData | MarkingFeedbackData;
}

export interface StudySessionState {
  studentId: string;
  activeDocumentId: string | null;
  selectedSubject: string;
  currentRevisionTopic: string;
  askedQuizQuestions: string[];
  recentInteractions: StudentInteractionRecord[];
  previousMarkingFeedback: Array<{
    id: string;
    timestamp: string;
    topic: string;
    question: string;
    score: number;
    maxScore: number;
    verdict: string;
  }>;
}

export interface GeneratedOutput {
  outputId: string;
  studentId: string;
  documentId: string;
  documentName: string;
  type: 'answer' | 'summary' | 'quiz' | 'practice_exam' | 'marking_feedback';
  title: string;
  topic: string;
  content: string;
  structuredData?: QuizQuestionItem[] | PracticeExamData | MarkingFeedbackData;
  citations: CitationRef[];
  createdAt: string;
}

export interface ProgressEntry {
  entryId: string;
  timestamp: string;
  documentId: string;
  documentName: string;
  topic: string;
  activityType: 'quiz' | 'practice_exam' | 'marking_feedback' | 'summary' | 'question';
  score?: number;
  maxScore?: number;
}

export interface ActivityRecord {
  runId: string;
  studentId: string;
  timestamp: string;
  documentId: string;
  studentQuestion: string;
  retrievedSections: CitationRef[];
  modelVersion: string;
  generatedResponse: string;
  processingDurationMs: number;
  tokenUsage: {
    promptTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  };
  finalStatus: SystemStatus;
  errorsEncountered: string | null;
  retentionExpiresAt: string;
}

export interface CentralConfig {
  modelName: string;
  modelDisplayName: string;
  systemPrompt: string;
  maxRetries: number;
  pilotMonthlyBudgetUsd: number;
  pilotMonthlyFreeTokenCap: number;
  budgetAlertThresholdRatio: number;
  clientOwner: string;
  h9loopSupport: string;
  lastUpdatedAt: string;
  lastApprovedBy: string;
}

export interface PendingConfigChange {
  changeId: string;
  requestedBy: string;
  requestedAt: string;
  proposedModelName: string;
  proposedSystemPrompt: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface PilotUsageSummary {
  monthlyRunCount: number;
  totalRunCount: number;
  monthlyTokensUsed: number;
  pilotMonthlyFreeTokenCap: number;
  usagePercentage: number;
  monthlyEstimatedCostUsd: number;
  pilotMonthlyBudgetUsd: number;
  budgetAlertTriggered: boolean;
  budgetAlertThresholdPercent: number;
  avgResponseTimeMs: number;
  doneCount: number;
  errorCount: number;
}
