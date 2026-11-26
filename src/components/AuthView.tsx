import { useState } from 'react';
import { BookOpen, CheckSquare, FileText, Lock, ShieldCheck } from 'lucide-react';
import { loginStudent, registerStudent, startGuestStudentSession } from '../api';
import type { StudentProfile } from '../types';

interface AuthViewProps {
  onAuthenticated: (token: string, student: StudentProfile) => void;
  onNavigateSection: (tab: 'privacy' | 'governance') => void;
}

export function AuthView({ onAuthenticated, onNavigateSection }: AuthViewProps) {
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [popiaConsentAccepted, setPopiaConsentAccepted] = useState(true);
  const [progressOptIn, setProgressOptIn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (authTab === 'login') {
        const res = await loginStudent({ email, password });
        onAuthenticated(res.token, res.student);
      } else {
        const res = await registerStudent({
          email,
          fullName,
          password,
          popiaConsentAccepted,
          progressOptIn,
        });
        onAuthenticated(res.token, res.student);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  async function handleQuickDemoSession() {
    setError(null);
    setLoading(true);
    try {
      const res = await startGuestStudentSession();
      onAuthenticated(res.token, res.student);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start study session.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-6 py-10 space-y-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Editorial Introduction & Photo */}
        <div className="lg:col-span-7 flex flex-col justify-between bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-8 space-y-5">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>Educational Technology Project</span>
              <span aria-hidden="true">·</span>
              <span>Student Learning &amp; Exam Preparation</span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-slate-900 tracking-tight leading-tight max-w-2xl">
              Accurate answers and revision built strictly from your study guides.
            </h1>

            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Upload your PDF study guides to ask questions, generate concise bullet-point
              summaries, practise non-repeating quizzes and formal mock exams, and receive
              detailed marking feedback anchored to chapter headings and page numbers.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={handleQuickDemoSession}
                disabled={loading}
                className="px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                {loading ? 'Starting Study Session...' : 'Start Isolated Student Session'}
              </button>
              <button
                type="button"
                onClick={() => onNavigateSection('privacy')}
                className="px-4 py-2.5 text-sm font-medium text-slate-700 hover:text-slate-900 border border-slate-200 hover:border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Read POPIA Notice
              </button>
            </div>
          </div>

          <div className="relative h-64 sm:h-72 lg:h-80 w-full bg-slate-100 border-t border-slate-200">
            {!imageFailed ? (
              <img
                src="/src/assets/images/studymate_desk_editorial_1795704117298.jpg"
                alt="Organized university study desk with an open textbook, handwritten revision notes, and natural daylight"
                referrerPolicy="no-referrer"
                onError={() => setImageFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-500 p-6">
                <BookOpen className="w-10 h-10 mb-2 text-slate-400" aria-hidden="true" />
                <span className="text-sm font-medium">StudyMate Academic Study Desk</span>
              </div>
            )}
          </div>
        </div>

        {/* Right Student Sign-In / Registration Card */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-between">
          <div className="space-y-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-slate-900">
                  Student Access
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Private document storage isolated per student account
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setError(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    authTab === 'login'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('register');
                    setError(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    authTab === 'register'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Create Account
                </button>
              </div>
            </div>

            {error && (
              <div
                className="p-3.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg"
                role="alert"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {authTab === 'register' && (
                <div>
                  <label
                    htmlFor="student-name"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Full Name
                  </label>
                  <input
                    id="student-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Thabo Mokoena"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="student-email"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Student Email
                </label>
                <input
                  id="student-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@university.edu"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="student-password"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Password
                </label>
                <input
                  id="student-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>

              {authTab === 'register' && (
                <div className="space-y-3 pt-1">
                  <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={popiaConsentAccepted}
                      onChange={(e) => setPopiaConsentAccepted(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                    <span>
                      I acknowledge how my uploaded PDF study guides and study questions are
                      processed for educational assistance under POPIA.
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={progressOptIn}
                      onChange={(e) => setProgressOptIn(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                    <span>
                      Optional: Retain my long-term revision progress across sessions (off by
                      default).
                    </span>
                  </label>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
              >
                {loading
                  ? 'Authenticating...'
                  : authTab === 'login'
                  ? 'Sign In to Study Workspace'
                  : 'Create Student Account'}
              </button>
            </form>
          </div>

          <div className="pt-6 mt-6 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
            <span>Project Administrator?</span>
            <button
              type="button"
              onClick={() => onNavigateSection('governance')}
              className="font-medium text-blue-700 hover:text-blue-800 underline underline-offset-4"
            >
              Open Governance &amp; Approvals
            </button>
          </div>
        </div>
      </div>

      {/* 4-Column Architectural Strip Below Hero Split */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pt-2">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <FileText className="w-5 h-5 text-blue-700" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-900">Read-Only Original PDFs</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Uploaded guides are validated, page-indexed, and stored untouched. Summaries and
            quizzes are saved as new outputs.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <BookOpen className="w-5 h-5 text-blue-700" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-900">Study-Guide Grounded</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Preserves your guide&apos;s exact definitions and structure, citing chapters and page
            numbers with zero fabricated facts.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <CheckSquare className="w-5 h-5 text-blue-700" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-900">Quizzes, Exams &amp; Marking</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Non-repeating session quizzes, structured practice papers, and detailed answer marking
            with improvement steps.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <div className="flex items-center gap-2">
            <Lock className="w-5 h-5 text-blue-700" aria-hidden="true" />
            <ShieldCheck className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>
          <h3 className="text-sm font-semibold text-slate-900">Strict Isolation &amp; POPIA</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Guides remain private to your student ID. Long-term progress tracking is disabled by
            default unless you opt in.
          </p>
        </div>
      </div>
    </div>
  );
}
