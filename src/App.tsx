import { useEffect, useState } from 'react';
import { fetchStudentWorkspace, deleteStudyGuide } from './api';
import { AuthView } from './components/AuthView';
import { DeleteDocumentModal } from './components/DeleteDocumentModal';
import { GovernanceView } from './components/GovernanceView';
import { OutputsAndProgressView } from './components/OutputsAndProgressView';
import { PrivacyPopiaView } from './components/PrivacyPopiaView';
import { StudyWorkspace } from './components/StudyWorkspace';
import { UploadGuideModal } from './components/UploadGuideModal';
import type {
  GeneratedOutput,
  GuideSummary,
  ProgressEntry,
  StudentProfile,
  StudySessionState,
} from './types';

type ActiveTab = 'workspace' | 'progress' | 'privacy' | 'governance';

export default function App() {
  // Tokens kept strictly in React memory (never persisted in localStorage)
  const [studentToken, setStudentToken] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const [student, setStudent] = useState<StudentProfile | null>(null);
  const [guides, setGuides] = useState<GuideSummary[]>([]);
  const [outputs, setOutputs] = useState<GeneratedOutput[]>([]);
  const [progress, setProgress] = useState<ProgressEntry[]>([]);
  const [session, setSession] = useState<StudySessionState | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('workspace');
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [guideToDelete, setGuideToDelete] = useState<GuideSummary | null>(null);
  const [budgetAlert, setBudgetAlert] = useState(false);

  async function loadWorkspace(token: string) {
    const data = await fetchStudentWorkspace(token);
    setStudent(data.student);
    setGuides(data.guides);
    setOutputs(data.outputs);
    setProgress(data.progress);
    setSession(data.session);
  }

  useEffect(() => {
    if (studentToken) {
      loadWorkspace(studentToken).catch(() => {
        setStudentToken(null);
        setStudent(null);
      });
    }
  }, [studentToken]);

  function handleStudentAuthenticated(token: string, profile: StudentProfile) {
    setStudentToken(token);
    setStudent(profile);
    setActiveTab('workspace');
  }

  function handleStudentSignOut() {
    setStudentToken(null);
    setStudent(null);
    setGuides([]);
    setOutputs([]);
    setProgress([]);
    setSession(null);
    setActiveTab('workspace');
  }

  async function handleConfirmDeleteGuide(documentId: string) {
    if (!studentToken) return;
    await deleteStudyGuide(studentToken, documentId);
    setGuideToDelete(null);
    await loadWorkspace(studentToken);
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('workspace')}
            className="font-display text-xl font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left"
          >
            StudyMate
          </button>

          {/* Zone 2: 4 concise single-line text navigation links */}
          <nav
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
            aria-label="Primary navigation"
          >
            <button
              type="button"
              onClick={() => setActiveTab('workspace')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'workspace' ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-blue-700' : ''
              }`}
            >
              Study Workspace
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('progress')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'progress' ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-blue-700' : ''
              }`}
            >
              VIEW PROGRESS
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('privacy')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'privacy' ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-blue-700' : ''
              }`}
            >
              POPIA &amp; Privacy
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('governance')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'governance' ? 'text-slate-900 underline underline-offset-8 decoration-2 decoration-blue-700' : ''
              }`}
            >
              Governance
            </button>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-3 shrink-0">
            {studentToken ? (
              <button
                type="button"
                onClick={() => setShowUploadModal(true)}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                UPLOAD GUIDE
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('workspace')}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Student Sign In
              </button>
            )}
          </div>
        </div>

        {/* Mobile navigation row */}
        <div className="md:hidden border-t border-slate-100 px-6 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium text-slate-600">
          <button
            type="button"
            onClick={() => setActiveTab('workspace')}
            className={`whitespace-nowrap shrink-0 ${activeTab === 'workspace' ? 'text-blue-700 font-semibold' : ''}`}
          >
            Workspace
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('progress')}
            className={`whitespace-nowrap shrink-0 ${activeTab === 'progress' ? 'text-blue-700 font-semibold' : ''}`}
          >
            VIEW PROGRESS
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('privacy')}
            className={`whitespace-nowrap shrink-0 ${activeTab === 'privacy' ? 'text-blue-700 font-semibold' : ''}`}
          >
            POPIA
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('governance')}
            className={`whitespace-nowrap shrink-0 ${activeTab === 'governance' ? 'text-blue-700 font-semibold' : ''}`}
          >
            Governance
          </button>
        </div>
      </header>

      {/* Optional 80% Budget Alert Notification */}
      {budgetAlert && (
        <div className="bg-amber-50 border-b border-amber-200 px-6 py-2.5 text-xs text-amber-900">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <span>
              Pilot monitoring alert: Monthly pilot token usage has reached 80% of the configured
              threshold. Project Owner has been flagged in Governance.
            </span>
            <button
              type="button"
              onClick={() => setBudgetAlert(false)}
              className="font-medium underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        {activeTab === 'governance' ? (
          <GovernanceView
            adminToken={adminToken}
            onAdminAuthenticated={setAdminToken}
            onAdminSignOut={() => setAdminToken(null)}
          />
        ) : activeTab === 'privacy' ? (
          <PrivacyPopiaView
            token={studentToken}
            student={student}
            onUpdatedPrivacy={(updatedStudent, updatedProgress) => {
              setStudent(updatedStudent);
              setProgress(updatedProgress);
            }}
            onAccountErased={handleStudentSignOut}
          />
        ) : !studentToken || !student || !session ? (
          <AuthView
            onAuthenticated={handleStudentAuthenticated}
            onNavigateSection={(tab) => setActiveTab(tab)}
          />
        ) : activeTab === 'progress' ? (
          <OutputsAndProgressView
            token={studentToken}
            student={student}
            session={session}
            outputs={outputs}
            progress={progress}
            onUpdated={(updatedStudent, updatedProgress) => {
              setStudent(updatedStudent);
              setProgress(updatedProgress);
            }}
          />
        ) : (
          <StudyWorkspace
            token={studentToken}
            guides={guides}
            session={session}
            onOpenUpload={() => setShowUploadModal(true)}
            onRequestDeleteGuide={(guide) => setGuideToDelete(guide)}
            onOpenProgress={() => setActiveTab('progress')}
            onSessionUpdated={(nextSession, nextOutputs, nextProgress) => {
              setSession(nextSession);
              if (nextOutputs) setOutputs(nextOutputs);
              if (nextProgress) setProgress(nextProgress);
            }}
            onBudgetAlert={(triggered) => setBudgetAlert(triggered)}
          />
        )}
      </main>

      {/* Clean Minimal Footer */}
      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-2">
            <span>StudyMate Educational Technology Project</span>
            {student && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-slate-700">{student.studentId}</span>
                <span aria-hidden="true">·</span>
                <span>{student.fullName}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('privacy')}
              className="hover:text-slate-900 transition-colors"
            >
              POPIA Privacy Notice
            </button>
            {studentToken && (
              <button
                type="button"
                onClick={handleStudentSignOut}
                className="text-slate-700 hover:text-slate-900 font-medium transition-colors"
              >
                Sign Out
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* Modals */}
      {showUploadModal && studentToken && (
        <UploadGuideModal
          token={studentToken}
          onClose={() => setShowUploadModal(false)}
          onUploaded={async () => {
            setShowUploadModal(false);
            await loadWorkspace(studentToken);
          }}
        />
      )}

      {guideToDelete && (
        <DeleteDocumentModal
          guide={guideToDelete}
          onCancel={() => setGuideToDelete(null)}
          onConfirmDelete={handleConfirmDeleteGuide}
        />
      )}
    </div>
  );
}
