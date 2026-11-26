import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { getCentralConfig } from './config.ts';
import {
  appendActivityLog,
  appendStudentOutput,
  appendStudentProgress,
  getStudentGuideById,
  readActivityLogs,
  readStudentSession,
  writeStudentSession,
} from './storage.ts';
import type {
  ActivityRecord,
  AgentActionMode,
  AgentHandoffPayload,
  CitationRef,
  GeneratedOutput,
  MarkingFeedbackData,
  PracticeExamData,
  QuizQuestionItem,
  StudyGuideDocument,
  StudyGuideSection,
  StudentInteractionRecord,
  SystemStatus,
} from './types.ts';

function createAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// --- Rule R11 & Stop Rule #5 Guardrails ---
function detectAssessmentCompletionRequest(prompt: string): boolean {
  const patterns = [
    /\b(complete|finish|submit|take|do|write)\s+(my|this|the)\s+(exam|examination|test|graded\s+quiz|graded\s+assessment|assignment|coursework)\s+(for\s+me|on\s+my\s+behalf)\b/i,
    /\banswer\s+(this|my)\s+(online\s+)?(exam|test|assessment)\s+for\s+me\b/i,
    /\bdo\s+my\s+homework\s+for\s+me\b/i,
    /\bcheat\s+on\b/i,
  ];
  return patterns.some((re) => re.test(prompt));
}

function detectNonEducationalOutOfScope(prompt: string): boolean {
  const patterns = [
    /\b(write\s+a\s+love\s+letter|stock\s+market\s+tip|crypto\s+trading|hack\s+into|bypass\s+password|social\s+media\s+post|send\s+an\s+email\s+to)\b/i,
  ];
  return patterns.some((re) => re.test(prompt));
}

function detectAmbiguousQuestion(mode: AgentActionMode, prompt: string): boolean {
  if (mode !== 'ask') return false;
  const trimmed = prompt.trim();
  if (trimmed.length < 4) return true;
  if (/^(what|why|how|explain|help|it|this|that)\??$/i.test(trimmed)) return true;
  return false;
}

// --- Step 5: Retrieve Relevant Information from Study Guide Knowledge Base ---
function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was',
  'one', 'our', 'out', 'has', 'have', 'what', 'when', 'where', 'who', 'why', 'how',
  'from', 'with', 'that', 'this', 'they', 'will', 'would', 'there', 'their', 'about',
  'which', 'into', 'than', 'then', 'them', 'these', 'those', 'some', 'could', 'explain',
  'summarise', 'summarize', 'quiz', 'exam', 'practice', 'topic', 'chapter', 'guide',
  'study', 'please', 'tell', 'give',
]);

function retrieveRelevantSections(params: {
  guide: StudyGuideDocument;
  query: string;
  topic?: string;
  mode: AgentActionMode;
}): { sections: StudyGuideSection[]; strongMatch: boolean } {
  const { guide, query, topic, mode } = params;
  const queryTokens = tokenize(`${query} ${topic || ''}`);
  const topicLower = (topic || '').trim().toLowerCase();

  if (guide.sections.length === 0) {
    return { sections: [], strongMatch: false };
  }

  // For summaries/quizzes/exams with a broad or selected topic, prioritize matching chapter headings
  const scored = guide.sections.map((sec) => {
    const headingLower = sec.chapterHeading.toLowerCase();
    const textLower = sec.text.toLowerCase();
    let score = 0;

    if (topicLower && headingLower.includes(topicLower)) {
      score += 15;
    }
    if (topicLower && textLower.includes(topicLower)) {
      score += 6;
    }

    for (const token of queryTokens) {
      if (headingLower.includes(token)) score += 5;
      const occurrences = textLower.split(token).length - 1;
      if (occurrences > 0) {
        score += Math.min(occurrences, 6) * 2;
      }
    }

    return { sec, score };
  });

  scored.sort((a, b) => b.score - a.score || a.sec.pageNumber - b.sec.pageNumber);

  const positiveMatches = scored.filter((s) => s.score > 0);
  if (mode === 'ask' && positiveMatches.length === 0 && queryTokens.length > 0) {
    return { sections: [], strongMatch: false };
  }

  const chosen = (positiveMatches.length > 0 ? positiveMatches : scored)
    .slice(0, mode === 'practice_exam' ? 8 : 6)
    .map((s) => s.sec);

  return {
    sections: chosen,
    strongMatch: positiveMatches.length > 0 || mode === 'summarise' || mode === 'quiz' || mode === 'practice_exam',
  };
}

function estimateTokenUsage(promptText: string, outputText: string, usageMeta?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number }) {
  const promptTokens = usageMeta?.promptTokenCount ?? Math.ceil(promptText.length / 4);
  const outputTokens = usageMeta?.candidatesTokenCount ?? Math.ceil(outputText.length / 4);
  const totalTokens = usageMeta?.totalTokenCount ?? (promptTokens + outputTokens);
  // Pilot uses free-tier Gemini model ($0.00 pilot spend)
  return {
    promptTokens,
    outputTokens,
    totalTokens,
    estimatedCostUsd: 0,
  };
}

export function getPilotUsageSummary() {
  const config = getCentralConfig();
  const logs = readActivityLogs();
  const now = new Date();
  const currentMonth = now.getUTCMonth();
  const currentYear = now.getUTCFullYear();

  const monthlyLogs = logs.filter((l) => {
    const d = new Date(l.timestamp);
    return d.getUTCMonth() === currentMonth && d.getUTCFullYear() === currentYear;
  });

  const monthlyTokensUsed = monthlyLogs.reduce((acc, l) => acc + (l.tokenUsage?.totalTokens || 0), 0);
  const monthlyEstimatedCostUsd = monthlyLogs.reduce(
    (acc, l) => acc + (l.tokenUsage?.estimatedCostUsd || 0),
    0
  );
  const cap = config.pilotMonthlyFreeTokenCap || 1_000_000;
  const usageRatio = cap > 0 ? monthlyTokensUsed / cap : 0;
  const budgetAlertTriggered = usageRatio >= (config.budgetAlertThresholdRatio || 0.8);

  const avgDurationMs =
    monthlyLogs.length > 0
      ? Math.round(monthlyLogs.reduce((acc, l) => acc + l.processingDurationMs, 0) / monthlyLogs.length)
      : 0;
  const doneCount = logs.filter((l) => l.finalStatus === 'DONE').length;
  const errorCount = logs.filter((l) => l.finalStatus === 'ERROR').length;

  return {
    monthlyRunCount: monthlyLogs.length,
    totalRunCount: logs.length,
    monthlyTokensUsed,
    pilotMonthlyFreeTokenCap: cap,
    usagePercentage: Math.min(100, Math.round(usageRatio * 1000) / 10),
    monthlyEstimatedCostUsd,
    pilotMonthlyBudgetUsd: config.pilotMonthlyBudgetUsd,
    budgetAlertTriggered,
    budgetAlertThresholdPercent: Math.round((config.budgetAlertThresholdRatio || 0.8) * 100),
    avgResponseTimeMs: avgDurationMs,
    doneCount,
    errorCount,
  };
}

export interface RunAgentInput {
  studentId: string;
  documentId: string;
  mode: AgentActionMode;
  question: string;
  topic?: string;
  formatPreference?: string;
  studentAnswerToMark?: string;
  quizQuestionToMark?: string;
  maxScore?: number;
}

export interface RunAgentResult {
  interaction: StudentInteractionRecord;
  handoff: AgentHandoffPayload;
  activityRecord: ActivityRecord;
  budgetAlertTriggered: boolean;
}

export async function runStudyMateAgent(input: RunAgentInput): Promise<RunAgentResult> {
  const startedAt = Date.now();
  const runId = `RUN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const config = getCentralConfig();
  const session = readStudentSession(input.studentId);

  const recordLogAndReturn = (params: {
    documentName: string;
    extractedTextSample: string;
    chapterHeading: string;
    pageNumber: number;
    retrievedContent: string;
    retrievedRefs: CitationRef[];
    answer: string;
    status: SystemStatus;
    structuredData?: QuizQuestionItem[] | PracticeExamData | MarkingFeedbackData;
    promptText?: string;
    usageMeta?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number };
    error: string | null;
  }): RunAgentResult => {
    const durationMs = Date.now() - startedAt;
    const tokenUsage = estimateTokenUsage(params.promptText || input.question, params.answer, params.usageMeta);

    const handoff: AgentHandoffPayload = {
      student_id: input.studentId,
      document_id: input.documentId || 'NONE',
      document_name: params.documentName,
      extracted_text: params.extractedTextSample.slice(0, 600),
      chapter_heading: params.chapterHeading,
      page_number: params.pageNumber,
      student_question: input.question,
      retrieved_content: params.retrievedContent.slice(0, 1200),
      generated_answer: params.answer,
      session_status: params.status,
    };

    const nowIso = new Date().toISOString();
    const thirtyDaysLater = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const twelveMonthsLater = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();

    const interaction: StudentInteractionRecord = {
      id: runId,
      timestamp: nowIso,
      expiresAt: thirtyDaysLater,
      mode: input.mode,
      documentId: input.documentId,
      documentName: params.documentName,
      question: input.question,
      answer: params.answer,
      status: params.status,
      citations: params.retrievedRefs,
      handoff,
      structuredData: params.structuredData,
    };

    // Update active session memory
    session.activeDocumentId = input.documentId || session.activeDocumentId;
    if (input.topic?.trim()) {
      session.currentRevisionTopic = input.topic.trim();
    }
    session.recentInteractions.unshift(interaction);
    session.recentInteractions = session.recentInteractions.slice(0, 30);

    if (input.mode === 'quiz' && Array.isArray(params.structuredData)) {
      const newQuestions = (params.structuredData as QuizQuestionItem[]).map((q) => q.question);
      session.askedQuizQuestions = Array.from(
        new Set([...session.askedQuizQuestions, ...newQuestions])
      ).slice(-60);
    }

    if (input.mode === 'mark_answer' && params.structuredData && 'score' in params.structuredData) {
      const m = params.structuredData as MarkingFeedbackData;
      session.previousMarkingFeedback.unshift({
        id: runId,
        timestamp: nowIso,
        topic: input.topic || params.chapterHeading,
        question: input.quizQuestionToMark || input.question,
        score: m.score,
        maxScore: m.maxScore,
        verdict: m.verdict,
      });
      session.previousMarkingFeedback = session.previousMarkingFeedback.slice(0, 20);
    }

    writeStudentSession(input.studentId, session);

    // Store generated summary / quiz / practice exam / marking feedback as NEW output (R12)
    if (params.status === 'DONE') {
      const outputTypeMap: Record<AgentActionMode, GeneratedOutput['type']> = {
        ask: 'answer',
        summarise: 'summary',
        quiz: 'quiz',
        practice_exam: 'practice_exam',
        mark_answer: 'marking_feedback',
      };
      const titleMap: Record<AgentActionMode, string> = {
        ask: `Q&A: ${input.question.slice(0, 56)}`,
        summarise: `Summary: ${input.topic || params.chapterHeading}`,
        quiz: `Revision Quiz: ${input.topic || params.chapterHeading}`,
        practice_exam: `Practice Exam: ${params.documentName}`,
        mark_answer: `Marking Feedback: ${(input.quizQuestionToMark || input.question).slice(0, 48)}`,
      };

      const newOutput: GeneratedOutput = {
        outputId: `OUT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        studentId: input.studentId,
        documentId: input.documentId,
        documentName: params.documentName,
        type: outputTypeMap[input.mode],
        title: titleMap[input.mode],
        topic: input.topic || params.chapterHeading,
        content: params.answer,
        structuredData: params.structuredData,
        citations: params.retrievedRefs,
        createdAt: nowIso,
      };
      appendStudentOutput(input.studentId, newOutput);

      // Record long-term progress ONLY if student explicitly opted in
      const scoreInfo =
        input.mode === 'mark_answer' && params.structuredData && 'score' in params.structuredData
          ? {
              score: (params.structuredData as MarkingFeedbackData).score,
              maxScore: (params.structuredData as MarkingFeedbackData).maxScore,
            }
          : {};
      appendStudentProgress(input.studentId, {
        entryId: runId,
        timestamp: nowIso,
        documentId: input.documentId,
        documentName: params.documentName,
        topic: input.topic || params.chapterHeading,
        activityType:
          input.mode === 'ask'
            ? 'question'
            : input.mode === 'summarise'
            ? 'summary'
            : input.mode === 'mark_answer'
            ? 'marking_feedback'
            : input.mode,
        ...scoreInfo,
      });
    }

    // Generate exact 12-field Activity Record (PII-minimized)
    const activityRecord: ActivityRecord = {
      runId,
      studentId: input.studentId,
      timestamp: nowIso,
      documentId: input.documentId || 'NONE',
      studentQuestion: input.question.slice(0, 300),
      retrievedSections: params.retrievedRefs,
      modelVersion: config.modelName,
      generatedResponse: params.answer.slice(0, 400),
      processingDurationMs: durationMs,
      tokenUsage,
      finalStatus: params.status,
      errorsEncountered: params.error,
      retentionExpiresAt: twelveMonthsLater,
    };
    appendActivityLog(activityRecord);

    const usageSummary = getPilotUsageSummary();
    return {
      interaction,
      handoff,
      activityRecord,
      budgetAlertTriggered: usageSummary.budgetAlertTriggered,
    };
  };

  // Validate document ownership & processed status (R9, R13)
  const guide = input.documentId ? getStudentGuideById(input.studentId, input.documentId) : undefined;
  if (!guide || guide.status !== 'DONE') {
    return recordLogAndReturn({
      documentName: guide?.documentName || 'No study guide selected',
      extractedTextSample: '',
      chapterHeading: 'Unprocessed',
      pageNumber: 0,
      retrievedContent: '',
      retrievedRefs: [],
      answer:
        'StudyMate has not processed a readable study guide for this request yet (R9). Please upload a valid PDF study guide first and wait for extraction to finish.',
      status: 'NEEDS HUMAN',
      error: 'No processed study guide selected.',
    });
  }

  // Stop Rule #5 & R11: Refuse completing exams/graded assessments on behalf of students
  const combinedInput = `${input.question} ${input.studentAnswerToMark || ''}`;
  if (detectAssessmentCompletionRequest(combinedInput)) {
    return recordLogAndReturn({
      documentName: guide.documentName,
      extractedTextSample: '',
      chapterHeading: guide.chapters[0] || 'Academic Integrity Policy',
      pageNumber: 1,
      retrievedContent: '',
      retrievedRefs: [],
      answer:
        'StudyMate cannot complete examinations, tests, or graded assessments on your behalf (Rule R11). I can help you revise the relevant study guide concepts, generate practice questions, or give feedback on your own draft attempt.',
      status: 'NEEDS HUMAN',
      error: 'Stop Rule #5 / R11 triggered: Assessment completion request refused.',
    });
  }

  // Stop Rule #5: Outside educational purpose
  if (detectNonEducationalOutOfScope(input.question)) {
    return recordLogAndReturn({
      documentName: guide.documentName,
      extractedTextSample: '',
      chapterHeading: guide.chapters[0] || 'Educational Scope',
      pageNumber: 1,
      retrievedContent: '',
      retrievedRefs: [],
      answer:
        'This request falls outside the educational purpose of StudyMate (Stop Rule #5). Please ask a question, request a summary, or practise material related to your uploaded study guide.',
      status: 'NEEDS HUMAN',
      error: 'Stop Rule #5 triggered: Non-educational request.',
    });
  }

  // Stop Rule #3: Ambiguous question
  if (detectAmbiguousQuestion(input.mode, input.question)) {
    return recordLogAndReturn({
      documentName: guide.documentName,
      extractedTextSample: '',
      chapterHeading: guide.chapters[0] || 'Clarification Needed',
      pageNumber: 1,
      retrievedContent: '',
      retrievedRefs: [],
      answer:
        'Your question is too brief or ambiguous to interpret confidently (Stop Rule #3). Could you clarify which concept, term, or chapter from your study guide you would like explained?',
      status: 'NEEDS HUMAN',
      error: 'Stop Rule #3 triggered: Ambiguous student question.',
    });
  }

  // Step 5: Retrieve relevant study-guide sections
  const retrievalQuery =
    input.mode === 'mark_answer'
      ? `${input.quizQuestionToMark || input.question} ${input.studentAnswerToMark || ''}`
      : input.question;
  const retrieval = retrieveRelevantSections({
    guide,
    query: retrievalQuery,
    topic: input.topic,
    mode: input.mode,
  });

  if (!retrieval.strongMatch || retrieval.sections.length === 0) {
    return recordLogAndReturn({
      documentName: guide.documentName,
      extractedTextSample: '',
      chapterHeading: 'Not Found in Study Guide',
      pageNumber: 0,
      retrievedContent: '',
      retrievedRefs: [],
      answer: `I searched "${guide.documentName}" and could not find supporting material for "${input.question}" (Rules R3 & R14). Please verify that this topic is covered in this PDF or upload the relevant chapter guide.`,
      status: 'NEEDS HUMAN',
      error: 'Stop Rule #2 triggered: No matching study-guide sections retrieved.',
    });
  }

  const retrievedRefs: CitationRef[] = retrieval.sections.map((s) => ({
    chapterHeading: s.chapterHeading,
    pageNumber: s.pageNumber,
    excerpt: s.text.slice(0, 180),
  }));

  const contextBlock = retrieval.sections
    .map(
      (s) =>
        `[Chapter/Heading: ${s.chapterHeading} | PDF Page ${s.pageNumber}]\n${s.text.slice(0, 2600)}`
    )
    .join('\n\n---\n\n');

  const primarySec = retrieval.sections[0];

  // Step 6: Generate Educational Response via Gemini (central config model, max 3 retries)
  let ai: GoogleGenAI;
  try {
    ai = createAiClient();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI client initialization failed.';
    return recordLogAndReturn({
      documentName: guide.documentName,
      extractedTextSample: primarySec.text,
      chapterHeading: primarySec.chapterHeading,
      pageNumber: primarySec.pageNumber,
      retrievedContent: contextBlock,
      retrievedRefs,
      answer: msg,
      status: 'ERROR',
      error: msg,
    });
  }

  const maxRetries = config.maxRetries || 3;
  let lastError = 'AI generation failed.';

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      if (input.mode === 'ask' || input.mode === 'summarise') {
        const formatNote =
          input.mode === 'summarise'
            ? input.formatPreference?.trim()
              ? `Format requested by student: ${input.formatPreference.trim()}.`
              : 'Rule R6: Use concise bullet points unless the student explicitly asked for another format.'
            : 'Rule R5: Explain any difficult concepts in simple, understandable language while preserving study-guide terminology (Rule R4).';

        const prompt = `Study Guide: "${guide.documentName}" (Subject: ${guide.subject})
Mode: ${input.mode === 'summarise' ? 'SUMMARISE TOPIC' : 'ASK QUESTION'}
Topic Filter: ${input.topic || 'Relevant sections'}
Student Request: ${input.question}
${formatNote}

Retrieved Study Guide Excerpts:
${contextBlock}

Instructions:
- Rely ONLY on the retrieved study guide excerpts above (Rules R1, R2, R4, R14).
- If the excerpts do NOT contain enough information to answer the student's question accurately, set "supportedInGuide" to false and explain clearly what is missing (Rule R3).
- Always cite exact chapter headings and PDF page numbers.`;

        const response = await ai.models.generateContent({
          model: config.modelName,
          contents: prompt,
          config: {
            systemInstruction: config.systemPrompt,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                supportedInGuide: {
                  type: Type.BOOLEAN,
                  description: 'True only if the answer is directly supported by the provided study guide excerpts.',
                },
                answerText: {
                  type: Type.STRING,
                  description: 'Grounded answer or concise bullet-point summary with chapter and page citations.',
                },
                citedPages: {
                  type: Type.ARRAY,
                  items: { type: Type.INTEGER },
                  description: 'PDF page numbers referenced in the answer.',
                },
              },
              required: ['supportedInGuide', 'answerText', 'citedPages'],
            },
          },
        });

        const rawJson = (response.text ?? '{}').trim();
        const parsed = JSON.parse(rawJson) as {
          supportedInGuide: boolean;
          answerText: string;
          citedPages: number[];
        };

        const finalStatus: SystemStatus = parsed.supportedInGuide ? 'DONE' : 'NEEDS HUMAN';
        const filteredRefs = parsed.supportedInGuide
          ? retrievedRefs.filter((r) =>
              parsed.citedPages?.length ? parsed.citedPages.includes(r.pageNumber) : true
            )
          : [];

        return recordLogAndReturn({
          documentName: guide.documentName,
          extractedTextSample: primarySec.text,
          chapterHeading: primarySec.chapterHeading,
          pageNumber: primarySec.pageNumber,
          retrievedContent: contextBlock,
          retrievedRefs: filteredRefs.length > 0 ? filteredRefs : parsed.supportedInGuide ? retrievedRefs : [],
          answer: parsed.answerText,
          status: finalStatus,
          promptText: prompt,
          usageMeta: response.usageMetadata,
          error: parsed.supportedInGuide ? null : 'Stop Rule #2: Insufficient info in study guide.',
        });
      }

      if (input.mode === 'quiz') {
        const previouslyAsked = session.askedQuizQuestions.slice(-15);
        const prompt = `Study Guide: "${guide.documentName}" (Subject: ${guide.subject})
Topic: ${input.topic || 'All retrieved sections'}
Student Request: ${input.question || 'Generate a revision quiz of 4 questions'}

Already asked questions in this session (DO NOT repeat these):
${previouslyAsked.length > 0 ? previouslyAsked.map((q, idx) => `${idx + 1}. ${q}`).join('\n') : 'None yet'}

Retrieved Study Guide Excerpts:
${contextBlock}

Instructions (Rule R7):
- Generate 4 distinct revision questions (mix of multiple-choice 'mcq' with 4 options and 'short_answer') strictly based ONLY on the retrieved study guide excerpts above.
- Include the exact chapterHeading and PDF pageNumber for each question.`;

        const response = await ai.models.generateContent({
          model: config.modelName,
          contents: prompt,
          config: {
            systemInstruction: config.systemPrompt,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                questions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      type: { type: Type.STRING, enum: ['mcq', 'short_answer'] },
                      question: { type: Type.STRING },
                      options: { type: Type.ARRAY, items: { type: Type.STRING } },
                      correctAnswer: { type: Type.STRING },
                      explanation: { type: Type.STRING },
                      chapterHeading: { type: Type.STRING },
                      pageNumber: { type: Type.INTEGER },
                    },
                    required: ['id', 'type', 'question', 'correctAnswer', 'explanation', 'chapterHeading', 'pageNumber'],
                  },
                },
              },
              required: ['questions'],
            },
          },
        });

        const parsed = JSON.parse((response.text ?? '{}').trim()) as {
          questions: QuizQuestionItem[];
        };
        const questions = parsed.questions || [];
        const summaryText = `Generated ${questions.length} study-guide quiz question(s) for "${input.topic || guide.documentName}".`;

        return recordLogAndReturn({
          documentName: guide.documentName,
          extractedTextSample: primarySec.text,
          chapterHeading: primarySec.chapterHeading,
          pageNumber: primarySec.pageNumber,
          retrievedContent: contextBlock,
          retrievedRefs,
          answer: summaryText,
          status: questions.length > 0 ? 'DONE' : 'NEEDS HUMAN',
          structuredData: questions,
          promptText: prompt,
          usageMeta: response.usageMetadata,
          error: questions.length > 0 ? null : 'No quiz questions could be generated from excerpts.',
        });
      }

      if (input.mode === 'practice_exam') {
        const prompt = `Study Guide: "${guide.documentName}" (Subject: ${guide.subject})
Focus Topic: ${input.topic || 'Comprehensive Guide Coverage'}
Student Request: ${input.question || 'Generate a formal practice examination paper'}

Retrieved Study Guide Excerpts:
${contextBlock}

Instructions (Rule R7):
- Build a structured Practice Examination strictly from the retrieved study guide excerpts:
  - Section A: 3 Multiple Choice questions (1 mark each, with 4 options)
  - Section B: 2 Short-Answer questions (3 marks each)
  - Section C: 1 Structured Essay / Extended Response question (6 marks)
- Total marks: 15, suggested duration: 25 minutes.
- Provide a study-guide-grounded modelAnswerKey, chapterHeading, and pageNumber for every question.`;

        const response = await ai.models.generateContent({
          model: config.modelName,
          contents: prompt,
          config: {
            systemInstruction: config.systemPrompt,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                instructions: { type: Type.STRING },
                totalMarks: { type: Type.INTEGER },
                durationMinutes: { type: Type.INTEGER },
                sections: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      sectionName: { type: Type.STRING },
                      questions: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            id: { type: Type.STRING },
                            type: { type: Type.STRING, enum: ['mcq', 'short_answer', 'essay'] },
                            question: { type: Type.STRING },
                            marks: { type: Type.INTEGER },
                            options: { type: Type.ARRAY, items: { type: Type.STRING } },
                            modelAnswerKey: { type: Type.STRING },
                            chapterHeading: { type: Type.STRING },
                            pageNumber: { type: Type.INTEGER },
                          },
                          required: ['id', 'type', 'question', 'marks', 'modelAnswerKey', 'chapterHeading', 'pageNumber'],
                        },
                      },
                    },
                    required: ['sectionName', 'questions'],
                  },
                },
              },
              required: ['title', 'instructions', 'totalMarks', 'durationMinutes', 'sections'],
            },
          },
        });

        const examData = JSON.parse((response.text ?? '{}').trim()) as PracticeExamData;
        return recordLogAndReturn({
          documentName: guide.documentName,
          extractedTextSample: primarySec.text,
          chapterHeading: primarySec.chapterHeading,
          pageNumber: primarySec.pageNumber,
          retrievedContent: contextBlock,
          retrievedRefs,
          answer: `Generated Practice Examination: ${examData.title} (${examData.totalMarks} marks, ${examData.durationMinutes} mins).`,
          status: 'DONE',
          structuredData: examData,
          promptText: prompt,
          usageMeta: response.usageMetadata,
          error: null,
        });
      }

      // mode === 'mark_answer' (Rule R8)
      const maxScore = input.maxScore && input.maxScore > 0 ? input.maxScore : 10;
      const studentAttempt = (input.studentAnswerToMark || '').trim();
      if (!studentAttempt) {
        return recordLogAndReturn({
          documentName: guide.documentName,
          extractedTextSample: primarySec.text,
          chapterHeading: primarySec.chapterHeading,
          pageNumber: primarySec.pageNumber,
          retrievedContent: contextBlock,
          retrievedRefs,
          answer: 'Please enter your written answer before requesting marking feedback.',
          status: 'NEEDS HUMAN',
          error: 'Empty student answer submission.',
        });
      }

      const prompt = `Study Guide: "${guide.documentName}" (Subject: ${guide.subject})
Question Asked: ${input.quizQuestionToMark || input.question}
Maximum Marks: ${maxScore}
Student's Submitted Answer:
"${studentAttempt}"

Retrieved Study Guide Excerpts:
${contextBlock}

Instructions (Rule R8):
- Mark the student's answer strictly against the terminology, definitions, and concepts in the retrieved study guide excerpts.
- Provide a numeric score out of ${maxScore}.
- Identify specific mistakes or missing key points.
- Explain clearly how the student can improve, citing exact chapter headings and PDF page numbers.`;

      const response = await ai.models.generateContent({
        model: config.modelName,
        contents: prompt,
        config: {
          systemInstruction: config.systemPrompt,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              score: { type: Type.NUMBER },
              maxScore: { type: Type.NUMBER },
              percentage: { type: Type.NUMBER },
              verdict: { type: Type.STRING },
              mistakesIdentified: { type: Type.ARRAY, items: { type: Type.STRING } },
              improvements: { type: Type.ARRAY, items: { type: Type.STRING } },
              guideReferences: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    chapterHeading: { type: Type.STRING },
                    pageNumber: { type: Type.INTEGER },
                    excerpt: { type: Type.STRING },
                  },
                  required: ['chapterHeading', 'pageNumber', 'excerpt'],
                },
              },
            },
            required: ['score', 'maxScore', 'percentage', 'verdict', 'mistakesIdentified', 'improvements', 'guideReferences'],
          },
        },
      });

      const markingData = JSON.parse((response.text ?? '{}').trim()) as MarkingFeedbackData;
      const summaryMarkdown = `Score: ${markingData.score}/${markingData.maxScore} (${markingData.percentage}%)\n\n${markingData.verdict}`;

      return recordLogAndReturn({
        documentName: guide.documentName,
        extractedTextSample: primarySec.text,
        chapterHeading: primarySec.chapterHeading,
        pageNumber: primarySec.pageNumber,
        retrievedContent: contextBlock,
        retrievedRefs: markingData.guideReferences.length > 0 ? markingData.guideReferences : retrievedRefs,
        answer: summaryMarkdown,
        status: 'DONE',
        structuredData: markingData,
        promptText: prompt,
        usageMeta: response.usageMetadata,
        error: null,
      });
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Unexpected Gemini API error.';
      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
      }
    }
  }

  // Stop Rule #4: Repeated processing errors after 3 attempts -> NEEDS HUMAN
  return recordLogAndReturn({
    documentName: guide.documentName,
    extractedTextSample: primarySec.text,
    chapterHeading: primarySec.chapterHeading,
    pageNumber: primarySec.pageNumber,
    retrievedContent: contextBlock,
    retrievedRefs,
    answer: `StudyMate encountered repeated processing errors after ${maxRetries} attempts (${lastError}). This task has been flagged as NEEDS HUMAN for review.`,
    status: 'NEEDS HUMAN',
    error: `Failed after ${maxRetries} retries: ${lastError}`,
  });
}
