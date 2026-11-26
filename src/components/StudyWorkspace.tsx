import { useEffect, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  FileText,
  Pause,
  Play,
  RotateCcw,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { runAgentAction, selectStudyGuide } from '../api';
import type {
  AgentActionMode,
  GeneratedOutput,
  GuideSummary,
  MarkingFeedbackData,
  PracticeExamData,
  ProgressEntry,
  QuizQuestionItem,
  StudentInteractionRecord,
  StudySessionState,
  SystemStatus,
} from '../types';
import { StatusBadge } from './StatusBadge';

interface StudyWorkspaceProps {
  token: string;
  guides: GuideSummary[];
  session: StudySessionState;
  onOpenUpload: () => void;
  onRequestDeleteGuide: (guide: GuideSummary) => void;
  onOpenProgress: () => void;
  onSessionUpdated: (
    session: StudySessionState,
    outputs?: GeneratedOutput[],
    progress?: ProgressEntry[]
  ) => void;
  onBudgetAlert: (triggered: boolean) => void;
}

const MODE_LABELS: Array<{ id: AgentActionMode; label: string }> = [
  { id: 'ask', label: 'ASK QUESTION' },
  { id: 'summarise', label: 'SUMMARISE TOPIC' },
  { id: 'quiz', label: 'GENERATE QUIZ' },
  { id: 'practice_exam', label: 'PRACTICE EXAM' },
  { id: 'mark_answer', label: 'MARK MY ANSWER' },
];

export function StudyWorkspace({
  token,
  guides,
  session,
  onOpenUpload,
  onRequestDeleteGuide,
  onOpenProgress,
  onSessionUpdated,
  onBudgetAlert,
}: StudyWorkspaceProps) {
  const [mode, setMode] = useState<AgentActionMode>('ask');
  const [systemStatus, setSystemStatus] = useState<SystemStatus>('WAITING');
  const [topicFilter, setTopicFilter] = useState(session.currentRevisionTopic || '');
  const [questionInput, setQuestionInput] = useState('');
  const [formatPref, setFormatPref] = useState('');
  const [markQuestion, setMarkQuestion] = useState('');
  const [markAnswerText, setMarkAnswerText] = useState('');
  const [markMaxScore, setMarkMaxScore] = useState(10);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedHandoffId, setExpandedHandoffId] = useState<string | null>(null);

  // Interactive Quiz local state
  const [selectedMcqChoices, setSelectedMcqChoices] = useState<Record<string, string>>({});
  const [revealedQuizAnswers, setRevealedQuizAnswers] = useState<Record<string, boolean>>({});

  // Practice Exam countdown timer
  const [examSecondsLeft, setExamSecondsLeft] = useState<number | null>(null);
  const [examTimerRunning, setExamTimerRunning] = useState(false);

  const activeGuide =
    guides.find((g) => g.documentId === session.activeDocumentId) || guides[0] || null;

  useEffect(() => {
    if (session.currentRevisionTopic) {
      setTopicFilter(session.currentRevisionTopic);
    }
  }, [session.currentRevisionTopic]);

  useEffect(() => {
    if (!examTimerRunning || examSecondsLeft === null || examSecondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setExamSecondsLeft((prev) => {
        if (prev === null || prev <= 1) {
          setExamTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [examTimerRunning, examSecondsLeft]);

  async function handleSelectGuide(documentId: string, chapterTopic?: string) {
    try {
      const res = await selectStudyGuide(token, documentId, chapterTopic);
      onSessionUpdated(res.session);
      if (chapterTopic !== undefined) {
        setTopicFilter(chapterTopic);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not select study guide.');
    }
  }

  async function handleRunAgent(e: React.FormEvent) {
    e.preventDefault();
    if (!activeGuide) {
      setErrorMsg('Please upload and select a readable PDF study guide first.');
      setSystemStatus('NEEDS HUMAN');
      return;
    }

    setErrorMsg(null);
    setSystemStatus('PROCESSING');

    const effectiveQuestion =
      mode === 'summarise'
        ? questionInput.trim() || `Summarise the key concepts for ${topicFilter || activeGuide.documentName}`
        : mode === 'quiz'
        ? questionInput.trim() || `Generate a revision quiz on ${topicFilter || activeGuide.documentName}`
        : mode === 'practice_exam'
        ? questionInput.trim() || `Generate a practice examination for ${topicFilter || activeGuide.documentName}`
        : mode === 'mark_answer'
        ? markQuestion.trim() || 'Mark student written response'
        : questionInput.trim();

    try {
      const res = await runAgentAction(token, {
        documentId: activeGuide.documentId,
        mode,
        question: effectiveQuestion,
        topic: topicFilter,
        formatPreference: mode === 'summarise' ? formatPref : undefined,
        studentAnswerToMark: mode === 'mark_answer' ? markAnswerText : undefined,
        quizQuestionToMark: mode === 'mark_answer' ? markQuestion : undefined,
        maxScore: mode === 'mark_answer' ? markMaxScore : undefined,
      });

      setSystemStatus(res.interaction.status);
      onBudgetAlert(res.budgetAlertTriggered);
      onSessionUpdated(res.session, res.outputs, res.progress);

      if (mode === 'ask') {
        setQuestionInput('');
      }
      if (mode === 'practice_exam' && res.interaction.structuredData) {
        const exam = res.interaction.structuredData as PracticeExamData;
        setExamSecondsLeft((exam.durationMinutes || 25) * 60);
        setExamTimerRunning(false);
      }
    } catch (err) {
      setSystemStatus('ERROR');
      setErrorMsg(err instanceof Error ? err.message : 'StudyMate request failed.');
    }
  }

  function handleSendQuestionToMarker(questionText: string, maxMarks = 5) {
    setMode('mark_answer');
    setMarkQuestion(questionText);
    setMarkMaxScore(maxMarks);
    setMarkAnswerText('');
  }

  function formatTimer(secs: number) {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function renderStructuredContent(item: StudentInteractionRecord) {
    if (item.mode === 'quiz' && Array.isArray(item.structuredData)) {
      const questions = item.structuredData as QuizQuestionItem[];
      return (
        <div className="space-y-4 mt-4">
          {questions.map((q, idx) => {
            const chosen = selectedMcqChoices[q.id];
            const isRevealed = revealedQuizAnswers[q.id];
            return (
              <div
                key={q.id}
                className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3"
              >
                <div className="flex items-start justify-between gap-4">
                  <p className="text-sm font-medium text-slate-900">
                    {idx + 1}. {q.question}
                  </p>
                  <span className="text-xs font-mono text-slate-500 whitespace-nowrap shrink-0">
                    {q.chapterHeading} · p.{q.pageNumber}
                  </span>
                </div>

                {q.type === 'mcq' && q.options && q.options.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {q.options.map((opt) => {
                      const active = chosen === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() =>
                            setSelectedMcqChoices((prev) => ({ ...prev, [q.id]: opt }))
                          }
                          className={`text-left px-3 py-2 text-xs rounded-md border transition-colors ${
                            active
                              ? 'bg-blue-50 border-blue-600 text-blue-900 font-medium'
                              : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setRevealedQuizAnswers((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                    }
                    className="text-xs font-medium text-blue-700 hover:text-blue-800 underline underline-offset-4"
                  >
                    {isRevealed ? 'Hide Guide Answer' : 'Check Guide Answer'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSendQuestionToMarker(q.question, q.type === 'mcq' ? 2 : 5)}
                    className="text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 bg-white px-2.5 py-1 rounded-md transition-colors"
                  >
                    Write &amp; Mark My Answer
                  </button>
                </div>

                {isRevealed && (
                  <div className="p-3 bg-white border border-slate-200 rounded-md text-xs space-y-1">
                    <p className="font-semibold text-emerald-800">
                      Study Guide Answer: {q.correctAnswer}
                    </p>
                    <p className="text-slate-600 leading-relaxed">{q.explanation}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      );
    }

    if (
      item.mode === 'practice_exam' &&
      item.structuredData &&
      'sections' in item.structuredData
    ) {
      const exam = item.structuredData as PracticeExamData;
      return (
        <div className="mt-4 border border-slate-200 rounded-lg bg-slate-50 overflow-hidden">
          <div className="px-5 py-4 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h4 className="font-display text-base font-semibold text-slate-900">{exam.title}</h4>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Total Marks: {exam.totalMarks} · Suggested Duration: {exam.durationMinutes} min
              </p>
            </div>
            {examSecondsLeft !== null && (
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums px-2.5 py-1 bg-slate-100 rounded-md border border-slate-200">
                  {formatTimer(examSecondsLeft)}
                </span>
                <button
                  type="button"
                  onClick={() => setExamTimerRunning((r) => !r)}
                  className="p-1.5 border border-slate-200 bg-white rounded-md text-slate-700 hover:text-slate-900"
                  aria-label={examTimerRunning ? 'Pause exam timer' : 'Start exam timer'}
                >
                  {examTimerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExamTimerRunning(false);
                    setExamSecondsLeft((exam.durationMinutes || 25) * 60);
                  }}
                  className="p-1.5 border border-slate-200 bg-white rounded-md text-slate-700 hover:text-slate-900"
                  aria-label="Reset exam timer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="p-5 space-y-5">
            <p className="text-xs text-slate-600">{exam.instructions}</p>
            {exam.sections.map((section) => (
              <div key={section.sectionName} className="space-y-3">
                <h5 className="text-xs font-semibold text-slate-800 border-b border-slate-200 pb-1.5">
                  {section.sectionName}
                </h5>
                {section.questions.map((q, qIdx) => {
                  const isShown = revealedQuizAnswers[q.id];
                  return (
                    <div key={q.id} className="p-4 bg-white border border-slate-200 rounded-lg space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-sm text-slate-900 font-medium">
                          Q{qIdx + 1}. {q.question}
                        </p>
                        <span className="text-xs font-mono text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
                          [{q.marks} marks] · p.{q.pageNumber}
                        </span>
                      </div>
                      {q.options && q.options.length > 0 && (
                        <ul className="space-y-1 text-xs text-slate-700 pl-4 list-disc">
                          {q.options.map((opt) => (
                            <li key={opt}>{opt}</li>
                          ))}
                        </ul>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedQuizAnswers((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                          }
                          className="text-xs font-medium text-blue-700 hover:text-blue-800 underline underline-offset-4"
                        >
                          {isShown ? 'Hide Memorandum Key' : 'View Memorandum Key'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSendQuestionToMarker(q.question, q.marks)}
                          className="text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 px-2.5 py-1 rounded-md"
                        >
                          Submit Answer for Marking
                        </button>
                      </div>
                      {isShown && (
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700 space-y-1">
                          <p className="font-semibold text-slate-900">
                            Model Key ({q.chapterHeading}, p.{q.pageNumber}):
                          </p>
                          <p className="leading-relaxed">{q.modelAnswerKey}</p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (
      item.mode === 'mark_answer' &&
      item.structuredData &&
      'score' in item.structuredData
    ) {
      const m = item.structuredData as MarkingFeedbackData;
      return (
        <div className="mt-4 p-5 bg-slate-50 border border-slate-200 rounded-lg space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div>
              <p className="text-xs text-slate-500">Marking Result</p>
              <p className="font-display text-2xl font-semibold text-slate-900 tabular-nums">
                {m.score} / {m.maxScore}{' '}
                <span className="text-sm font-mono text-slate-600">({m.percentage}%)</span>
              </p>
            </div>
            <p className="text-xs text-slate-700 max-w-md">{m.verdict}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-3.5 bg-white border border-slate-200 rounded-lg space-y-2">
              <h5 className="text-xs font-semibold text-slate-900">Mistakes &amp; Gaps Identified</h5>
              {m.mistakesIdentified.length > 0 ? (
                <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                  {m.mistakesIdentified.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-emerald-700">No conceptual mistakes identified.</p>
              )}
            </div>

            <div className="p-3.5 bg-white border border-slate-200 rounded-lg space-y-2">
              <h5 className="text-xs font-semibold text-slate-900">How to Improve</h5>
              <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                {m.improvements.map((imp, i) => (
                  <li key={i}>{imp}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      );
    }

    return null;
  }

  return (
    <div className="max-w-7xl mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left Sidebar: Student Study Guides & Session Memory */}
      <aside className="lg:col-span-4 space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">
              My Study Guides
            </h2>
            <button
              type="button"
              onClick={onOpenUpload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>UPLOAD GUIDE</span>
            </button>
          </div>

          {guides.length === 0 ? (
            <div className="p-5 bg-slate-50 border border-dashed border-slate-300 rounded-lg text-center space-y-3">
              <BookOpen className="w-7 h-7 text-slate-400 mx-auto" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-800">No study guides uploaded yet</p>
                <p className="text-xs text-slate-500">
                  Upload a PDF study guide to begin asking questions, summarising chapters, or
                  practising quizzes.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenUpload}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
              >
                Upload First PDF Guide
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {guides.map((guide) => {
                const isSelected = activeGuide?.documentId === guide.documentId;
                return (
                  <div
                    key={guide.documentId}
                    className={`p-3.5 rounded-lg border transition-colors ${
                      isSelected
                        ? 'bg-blue-50/60 border-blue-600'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleSelectGuide(guide.documentId)}
                        className="text-left flex-1 min-w-0"
                      >
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {guide.documentName}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums truncate">
                          {guide.subject} · {guide.pageCount} pages ·{' '}
                          {(guide.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => onRequestDeleteGuide(guide)}
                        title="DELETE DOCUMENT"
                        aria-label={`DELETE DOCUMENT ${guide.documentName}`}
                        className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-slate-200/70">
                      <span className="text-[11px] font-mono text-slate-500">
                        {guide.chapters.length} chapters indexed
                      </span>
                      <button
                        type="button"
                        onClick={() => onRequestDeleteGuide(guide)}
                        className="text-[11px] font-medium text-red-700 hover:text-red-800 whitespace-nowrap"
                      >
                        DELETE DOCUMENT
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Chapters / Topics Index */}
        {activeGuide && activeGuide.chapters.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-900">
                Indexed Chapters &amp; Topics
              </h3>
              <button
                type="button"
                onClick={() => handleSelectGuide(activeGuide.documentId, '')}
                className="text-[11px] text-blue-700 hover:underline"
              >
                All Chapters
              </button>
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
              {activeGuide.chapters.map((chap) => {
                const active = topicFilter === chap;
                return (
                  <button
                    key={chap}
                    type="button"
                    onClick={() => handleSelectGuide(activeGuide.documentId, chap)}
                    className={`w-full text-left py-2 px-2 text-xs rounded-md transition-colors truncate ${
                      active
                        ? 'bg-blue-50 text-blue-800 font-medium'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    {chap}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Active Session Memory */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-900">Active Study Session</h3>
            <button
              type="button"
              onClick={onOpenProgress}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 underline underline-offset-4 whitespace-nowrap"
            >
              VIEW PROGRESS
            </button>
          </div>
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Subject</dt>
              <dd className="text-slate-900 font-medium truncate max-w-[180px]">
                {session.selectedSubject || activeGuide?.subject || 'None selected'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Revision Topic</dt>
              <dd className="text-slate-900 font-medium truncate max-w-[180px]">
                {topicFilter || 'Full Guide'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Quiz Questions Asked</dt>
              <dd className="font-mono text-slate-900 tabular-nums">
                {session.askedQuizQuestions.length}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Marked Answers</dt>
              <dd className="font-mono text-slate-900 tabular-nums">
                {session.previousMarkingFeedback.length}
              </dd>
            </div>
          </dl>
        </div>
      </aside>

      {/* Right Main Study Console */}
      <section className="lg:col-span-8 space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          {/* Workspace Header & Status Word */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {activeGuide
                    ? `${activeGuide.documentName} · ${activeGuide.subject}`
                    : 'No study guide selected'}
                </span>
              </div>
              <h2 className="font-display text-xl font-semibold text-slate-900 mt-1">
                StudyMate Knowledge Workspace
              </h2>
            </div>
            <StatusBadge status={systemStatus} />
          </div>

          {/* 5 Action Mode Tabs */}
          <div
            className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg"
            role="tablist"
            aria-label="StudyMate action modes"
          >
            {MODE_LABELS.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={mode === m.id}
                onClick={() => {
                  setMode(m.id);
                  setErrorMsg(null);
                }}
                className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mode === m.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Active Action Form */}
          <form onSubmit={handleRunAgent} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="topic-filter"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Chapter / Revision Topic (Optional)
                </label>
                <input
                  id="topic-filter"
                  type="text"
                  value={topicFilter}
                  onChange={(e) => setTopicFilter(e.target.value)}
                  placeholder="e.g. Chapter 2 or Photosynthesis"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {mode === 'summarise' && (
                <div>
                  <label
                    htmlFor="format-pref"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Summary Format (Default: Concise Bullets)
                  </label>
                  <input
                    id="format-pref"
                    type="text"
                    value={formatPref}
                    onChange={(e) => setFormatPref(e.target.value)}
                    placeholder="Leave blank for concise bullet points (R6)"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}

              {mode === 'mark_answer' && (
                <div>
                  <label
                    htmlFor="mark-max-score"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Maximum Marks
                  </label>
                  <input
                    id="mark-max-score"
                    type="number"
                    min={1}
                    max={100}
                    value={markMaxScore}
                    onChange={(e) => setMarkMaxScore(Number(e.target.value) || 10)}
                    className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}
            </div>

            {mode === 'mark_answer' ? (
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="mark-question"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Question Being Answered
                  </label>
                  <input
                    id="mark-question"
                    type="text"
                    required
                    value={markQuestion}
                    onChange={(e) => setMarkQuestion(e.target.value)}
                    placeholder="Paste or type the study guide / quiz question..."
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="mark-answer-text"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Your Written Answer
                  </label>
                  <textarea
                    id="mark-answer-text"
                    rows={4}
                    required
                    value={markAnswerText}
                    onChange={(e) => setMarkAnswerText(e.target.value)}
                    placeholder="Write your answer here. StudyMate will score it against your study guide, list mistakes, and explain how to improve."
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label
                  htmlFor="student-question"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  {mode === 'ask'
                    ? 'Ask a Question About Your Study Guide'
                    : mode === 'summarise'
                    ? 'Specific Focus or Instructions (Optional)'
                    : mode === 'quiz'
                    ? 'Quiz Instructions (Optional — avoids repeating previous session questions)'
                    : 'Practice Exam Scope / Instructions (Optional)'}
                </label>
                <textarea
                  id="student-question"
                  rows={3}
                  required={mode === 'ask'}
                  value={questionInput}
                  onChange={(e) => setQuestionInput(e.target.value)}
                  placeholder={
                    mode === 'ask'
                      ? 'e.g. Explain the definition and stages of mitosis according to Chapter 3...'
                      : mode === 'summarise'
                      ? 'e.g. Summarise the main causes and outcomes in concise bullets'
                      : mode === 'quiz'
                      ? 'e.g. Create 4 revision questions on Chapter 2 key definitions'
                      : 'e.g. Generate a 15-mark practice exam covering Sections 1 to 3'
                  }
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}

            {errorMsg && (
              <div
                className="p-3.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg"
                role="alert"
              >
                {errorMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-slate-500">
                Grounded strictly in your uploaded PDF · Cites chapters &amp; page numbers · Never
                completes graded exams (R11)
              </p>
              <button
                type="submit"
                disabled={systemStatus === 'PROCESSING'}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {systemStatus === 'PROCESSING'
                    ? 'Processing...'
                    : MODE_LABELS.find((m) => m.id === mode)?.label}
                </span>
              </button>
            </div>
          </form>
        </div>

        {/* StudyMate Grounded Responses Stream */}
        <div className="space-y-4">
          {session.recentInteractions.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Ready for Your First Study Prompt
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                Select a study guide on the left (or upload one with UPLOAD GUIDE), choose an
                action above, and StudyMate will retrieve exact study-guide sections before
                responding.
              </p>
            </div>
          ) : (
            session.recentInteractions.map((item) => {
              const showHandoff = expandedHandoffId === item.id;
              return (
                <article
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-800 uppercase">
                        {item.mode.replace('_', ' ')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.documentName}</span>
                      <span aria-hidden="true">·</span>
                      <time className="font-mono tabular-nums">
                        {new Date(item.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </time>
                    </div>
                    <StatusBadge status={item.status} compact />
                  </div>

                  <p className="text-sm font-semibold text-slate-900">{item.question}</p>

                  <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                    {item.answer}
                  </div>

                  {renderStructuredContent(item)}

                  {/* Citations */}
                  {item.citations.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 space-y-1.5">
                      <p className="text-[11px] font-medium text-slate-500">
                        Study Guide Citations
                      </p>
                      <div className="text-xs text-slate-600 space-y-1">
                        {item.citations.map((c, idx) => (
                          <div key={idx} className="flex items-baseline gap-2">
                            <span className="font-mono text-slate-800 whitespace-nowrap shrink-0">
                              p.{c.pageNumber}
                            </span>
                            <span className="text-slate-500" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-medium text-slate-700">{c.chapterHeading}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 10-Field Agent Handoff Inspector */}
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setExpandedHandoffId(showHandoff ? null : item.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
                    >
                      {showHandoff ? (
                        <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{showHandoff ? 'Hide 10-Field Step Handoff' : 'Inspect 10-Field Step Handoff'}</span>
                    </button>

                    {showHandoff && (
                      <div className="mt-3 p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono space-y-1.5 overflow-x-auto">
                        <div>student_id: {item.handoff.student_id}</div>
                        <div>document_id: {item.handoff.document_id}</div>
                        <div>document_name: {item.handoff.document_name}</div>
                        <div>chapter_heading: {item.handoff.chapter_heading}</div>
                        <div>page_number: {item.handoff.page_number}</div>
                        <div>session_status: {item.handoff.session_status}</div>
                        <div>student_question: {item.handoff.student_question}</div>
                        <div className="text-slate-600">
                          retrieved_content: {item.handoff.retrieved_content.slice(0, 260)}...
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
