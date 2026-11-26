import { useState } from 'react';
import { ShieldCheck, Trash2 } from 'lucide-react';
import { deleteAllStudentAccountData, updatePrivacySettings } from '../api';
import type { ProgressEntry, StudentProfile } from '../types';

interface PrivacyPopiaViewProps {
  token: string | null;
  student: StudentProfile | null;
  onUpdatedPrivacy: (student: StudentProfile, progress: ProgressEntry[]) => void;
  onAccountErased: () => void;
}

export function PrivacyPopiaView({
  token,
  student,
  onUpdatedPrivacy,
  onAccountErased,
}: PrivacyPopiaViewProps) {
  const [confirmErase, setConfirmErase] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function handleToggleProgress(nextVal: boolean) {
    if (!token) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await updatePrivacySettings(token, {
        progressOptIn: nextVal,
        purgeRetainedProgress: !nextVal,
      });
      onUpdatedPrivacy(res.student, res.progress);
      setFeedback(
        nextVal
          ? 'Long-term progress tracking enabled.'
          : 'Long-term progress tracking disabled and retained history purged.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleEraseAllData() {
    if (!token || !confirmErase) return;
    setBusy(true);
    try {
      await deleteAllStudentAccountData(token);
      onAccountErased();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-6 py-8 space-y-8">
      <section className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="w-4 h-4 text-blue-700" aria-hidden="true" />
              <span>Data &amp; Compliance</span>
              <span aria-hidden="true">·</span>
              <span>POPIA Governance &amp; Student Privacy Controls</span>
            </div>
            <h1 className="font-display text-2xl font-semibold text-slate-900">
              Privacy, Retention &amp; POPIA Compliance
            </h1>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm text-slate-700 leading-relaxed">
          <div className="space-y-2">
            <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
              Responsible Party &amp; Operator
            </h2>
            <p className="text-xs text-slate-600">
              Under the Protection of Personal Information Act (POPIA), the Educational Technology
              Project client is identified as the <strong>Responsible Party</strong>, with
              technical service providers (including H9loop support) acting as{' '}
              <strong>Operators</strong> where applicable.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
              Lawful Basis &amp; Isolation (Rule R13)
            </h2>
            <p className="text-xs text-slate-600">
              Student information and uploaded study guides are processed strictly on the lawful
              basis of student consent and educational support delivery. One student&apos;s
              documents are never shared with or accessible by another student.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
              Cross-Border AI Processing Notice
            </h2>
            <p className="text-xs text-slate-600">
              Study-guide excerpts and questions are transmitted securely over HTTPS to the Gemini AI
              API for educational synthesis. Cross-border data transfers, privacy policies, and
              retention schedules must be reviewed with the client&apos;s POPIA adviser prior to
              broad deployment.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
              Least Access &amp; Secret Hygiene
            </h2>
            <p className="text-xs text-slate-600">
              StudyMate has access only to your uploaded study guides and active study session. No
              social media, email sending, payment systems, or personal files are accessed. Passwords
              and API keys are never stored in prompts or logs.
            </p>
          </div>
        </div>

        {/* Retention Schedule Table */}
        <div className="space-y-3 pt-2">
          <h2 className="text-sm font-semibold text-slate-900">Data Categories &amp; Retention Schedule</h2>
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Data Touched</th>
                  <th className="py-2.5 px-4 font-medium">Storage Location</th>
                  <th className="py-2.5 px-4 font-medium">Retention Policy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                <tr>
                  <td className="py-2.5 px-4 font-medium text-slate-900">Uploaded study guides</td>
                  <td className="py-2.5 px-4">Student-specific document storage (read-only PDF)</td>
                  <td className="py-2.5 px-4">Until student deletes or account retention expires</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-medium text-slate-900">Extracted PDF text</td>
                  <td className="py-2.5 px-4">Isolated knowledge-base storage</td>
                  <td className="py-2.5 px-4">Same retention period as source document</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-medium text-slate-900">Student questions</td>
                  <td className="py-2.5 px-4">Student session database</td>
                  <td className="py-2.5 px-4">30 days by default</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-medium text-slate-900">Generated quizzes &amp; summaries</td>
                  <td className="py-2.5 px-4">Student-specific output storage</td>
                  <td className="py-2.5 px-4">Until deleted or account retention expires</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-medium text-slate-900">Long-term student progress</td>
                  <td className="py-2.5 px-4">Opt-in progress store</td>
                  <td className="py-2.5 px-4">Not retained by default unless student opts in</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 font-medium text-slate-900">Activity logs</td>
                  <td className="py-2.5 px-4">Secure logging database (PII-minimised)</td>
                  <td className="py-2.5 px-4">12 months, subject to compliance approval</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {student && token && (
        <section className="bg-white border border-slate-200 rounded-xl p-8 space-y-5">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Your Student Privacy Controls ({student.studentId})
          </h2>

          {feedback && (
            <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
              {feedback}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 py-3 border-b border-slate-200">
            <div>
              <p className="text-sm font-medium text-slate-900">Long-Term Progress Retention</p>
              <p className="text-xs text-slate-500">
                Currently: {student.progressOptIn ? 'Opted In (Retaining)' : 'Disabled (Default)'}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleToggleProgress(!student.progressOptIn)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 hover:border-slate-400 rounded-lg text-slate-800 transition-colors"
            >
              {student.progressOptIn ? 'Disable & Clear Progress' : 'Opt In to Progress Tracking'}
            </button>
          </div>

          <div className="space-y-3 pt-1">
            <p className="text-sm font-medium text-red-800">
              Permanently Erase Student Account &amp; All Study Guides
            </p>
            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmErase}
                onChange={(e) => setConfirmErase(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-red-600 focus:ring-red-600"
              />
              <span>
                I confirm I want to permanently delete my student account, all uploaded PDFs,
                extracted text, session history, and generated outputs.
              </span>
            </label>
            <button
              type="button"
              disabled={!confirmErase || busy}
              onClick={handleEraseAllData}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Erase All My StudyMate Data</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
