import { useState } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import type { GuideSummary } from '../types';

interface DeleteDocumentModalProps {
  guide: GuideSummary;
  onCancel: () => void;
  onConfirmDelete: (documentId: string) => Promise<void>;
}

export function DeleteDocumentModal({
  guide,
  onCancel,
  onConfirmDelete,
}: DeleteDocumentModalProps) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm() {
    setDeleting(true);
    setError(null);
    try {
      await onConfirmDelete(guide.documentId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete document.');
      setDeleting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-doc-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden shadow-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2 text-red-700">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <h2 id="delete-doc-title" className="font-display text-base font-semibold text-slate-900">
              Confirm Permanent Deletion
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
            aria-label="Close confirmation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-sm text-slate-700 leading-relaxed">
            You are about to permanently delete{' '}
            <span className="font-semibold text-slate-900">{guide.documentName}</span>, along with
            its extracted study-guide text and all summaries, quizzes, and feedback generated from
            it.
          </p>
          <p className="text-xs text-slate-500">
            This action cannot be undone. In accordance with StudyMate approval and POPIA data
            controls, permanent deletion requires your explicit confirmation.
          </p>

          {error && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onCancel}
              disabled={deleting}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 rounded-lg transition-colors"
            >
              Keep Study Guide
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={deleting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{deleting ? 'Deleting...' : 'DELETE DOCUMENT'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
