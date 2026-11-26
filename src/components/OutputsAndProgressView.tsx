import { useState } from 'react';
import { BarChart3, BookMarked, CheckCircle2, Lock } from 'lucide-react';
import { updatePrivacySettings } from '../api';
import type {
  GeneratedOutput,
  ProgressEntry,
  StudentProfile,
  StudySessionState,
} from '../types';

interface OutputsAndProgressViewProps {
  token: string;
  student: StudentProfile;
  session: StudySessionState;
  outputs: GeneratedOutput[];
  progress: ProgressEntry[];
  onUpdated: (student: StudentProfile, progress: ProgressEntry[]) => void;
}

export function OutputsAndProgressView({
  token,
  student,
  session,
  outputs,
  progress,
  onUpdated,
}: OutputsAndProgressViewProps) {
  const [filterType, setFilterType] = useState<'all' | GeneratedOutput['type']>('all');
  const [updatingOptIn, setUpdatingOptIn] = useState(false);

  const filteredOutputs =
    filterType === 'all' ? outputs : outputs.filter((o) => o.type === filterType);

  const markedEntries = progress.filter((p) => typeof p.score === 'number' && p.maxScore);
  const averagePercentage =
    markedEntries.length > 0
      ? Math.round(
          (markedEntries.reduce((acc, p) => acc + (p.score || 0) / (p.maxScore || 1), 0) /
            markedEntries.length) *
            100
        )
      : null;

  async function handleToggleProgressOptIn(enable: boolean) {
    setUpdatingOptIn(true);
    try {
      const res = await updatePrivacySettings(token, {
        progressOptIn: enable,
        purgeRetainedProgress: !enable,
      });
      onUpdated(res.student, res.progress);
    } finally {
      setUpdatingOptIn(false);
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
      {/* Progress Tracking Opt-In & Session Progress */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <BarChart3 className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
              <span>VIEW PROGRESS</span>
              <span aria-hidden="true">·</span>
              <span>Session &amp; Long-Term Revision Tracking</span>
            </div>
            <h2 className="font-display text-2xl font-semibold text-slate-900">
              Learning Progress &amp; Saved Study Outputs
            </h2>
          </div>

          <div className="flex items-center gap-3">
            {student.progressOptIn ? (
              <button
                type="button"
                disabled={updatingOptIn}
                onClick={() => handleToggleProgressOptIn(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:border-slate-400 rounded-lg transition-colors whitespace-nowrap"
              >
                {updatingOptIn ? 'Updating...' : 'Opt Out & Purge Long-Term History'}
              </button>
            ) : (
              <button
                type="button"
                disabled={updatingOptIn}
                onClick={() => handleToggleProgressOptIn(true)}
                className="px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
              >
                {updatingOptIn ? 'Saving...' : 'Opt In to Long-Term Progress Tracking'}
              </button>
            )}
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="text-xs text-slate-500">Session Interactions</p>
            <p className="font-mono text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
              {session.recentInteractions.length}
            </p>
          </div>
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="text-xs text-slate-500">Quiz Questions Asked</p>
            <p className="font-mono text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
              {session.askedQuizQuestions.length}
            </p>
          </div>
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="text-xs text-slate-500">Saved Study Outputs</p>
            <p className="font-mono text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
              {outputs.length}
            </p>
          </div>
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="text-xs text-slate-500">Opt-In Average Mark</p>
            <p className="font-mono text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
              {student.progressOptIn && averagePercentage !== null ? `${averagePercentage}%` : '—'}
            </p>
          </div>
        </div>

        {!student.progressOptIn ? (
          <div className="flex items-start gap-3 p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
            <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold text-slate-800">
                Long-term student progress is disabled by default
              </p>
              <p>
                StudyMate remembers your active study session (current topic, quiz questions asked,
                and recent marking feedback), while long-term historical progress is only retained if
                you explicitly opt in above.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs text-emerald-700 font-medium">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>Long-term progress tracking is active (Opted In)</span>
            </div>
            {progress.length === 0 ? (
              <p className="text-xs text-slate-500">
                No long-term progress entries recorded yet. Ask questions, generate summaries, or
                mark answers to record progress.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Date</th>
                      <th className="py-2.5 px-4 font-medium">Study Guide</th>
                      <th className="py-2.5 px-4 font-medium">Topic</th>
                      <th className="py-2.5 px-4 font-medium">Activity</th>
                      <th className="py-2.5 px-4 font-medium text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {progress.slice(0, 25).map((entry) => (
                      <tr key={entry.entryId} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                          {new Date(entry.timestamp).toLocaleDateString()}
                        </td>
                        <td className="py-2.5 px-4 text-slate-900 font-medium truncate max-w-[180px]">
                          {entry.documentName}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 truncate max-w-[180px]">
                          {entry.topic}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700 capitalize">
                          {entry.activityType.replace('_', ' ')}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-right text-slate-900 tabular-nums">
                          {typeof entry.score === 'number' && entry.maxScore
                            ? `${entry.score}/${entry.maxScore}`
                            : 'Completed'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Saved Generated Outputs (Stored Separately from Read-Only Original PDFs per R12) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <BookMarked className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
              <span>Generated Outputs Archive</span>
              <span aria-hidden="true">·</span>
              <span>Stored separately from original PDFs (Rule R12)</span>
            </div>
            <h3 className="font-display text-lg font-semibold text-slate-900 mt-1">
              Saved Summaries, Quizzes, Exams &amp; Feedback
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'summary', label: 'Summaries' },
                { id: 'quiz', label: 'Quizzes' },
                { id: 'practice_exam', label: 'Exams' },
                { id: 'marking_feedback', label: 'Marking' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filterType === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredOutputs.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            No saved outputs match this filter yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredOutputs.map((out) => (
              <div key={out.outputId} className="py-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-slate-900">{out.title}</h4>
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    {out.documentName} · {new Date(out.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap line-clamp-4">
                  {out.content}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
