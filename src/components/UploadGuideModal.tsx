import { useRef, useState } from 'react';
import { AlertCircle, FileUp, Loader2, X } from 'lucide-react';
import { uploadStudyGuide } from '../api';
import type { GuideSummary, SystemStatus } from '../types';
import { StatusBadge } from './StatusBadge';

interface UploadGuideModalProps {
  token: string;
  onClose: () => void;
  onUploaded: (guide: GuideSummary, message: string) => void;
}

export function UploadGuideModal({ token, onClose, onUploaded }: UploadGuideModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [subject, setSubject] = useState('');
  const [status, setStatus] = useState<SystemStatus>('WAITING');
  const [error, setError] = useState<string | null>(null);

  async function handleUploadSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please choose a PDF study guide to upload.');
      return;
    }
    setError(null);
    setStatus('PROCESSING');

    try {
      const result = await uploadStudyGuide(token, selectedFile, subject || 'General Studies');
      setStatus('DONE');
      onUploaded(result.guide, result.message);
    } catch (err) {
      const typedErr = err as Error & { statusWord?: SystemStatus };
      setStatus(typedErr.statusWord || 'NEEDS HUMAN');
      setError(
        typedErr.message ||
          'The PDF could not be processed. Please upload a readable, text-based PDF version.'
      );
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-guide-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden shadow-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <h2 id="upload-guide-title" className="font-display text-lg font-semibold text-slate-900">
              UPLOAD GUIDE
            </h2>
            <StatusBadge status={status} compact />
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={status === 'PROCESSING'}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors disabled:opacity-40"
            aria-label="Close upload dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleUploadSubmit} className="p-6 space-y-5">
          <div className="text-xs text-slate-600 space-y-1">
            <p>
              Steps 1–3: StudyMate validates your PDF (max 25 MB), extracts chapters and page
              numbers, and builds a private searchable knowledge base for your account.
            </p>
            <p className="text-slate-500">
              Rule R12: Your original PDF is stored read-only and is never modified or overwritten.
            </p>
          </div>

          <div>
            <label htmlFor="guide-subject" className="block text-xs font-medium text-slate-700 mb-1.5">
              Subject / Module Name
            </label>
            <input
              id="guide-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Molecular Biology 201 or Constitutional Law"
              disabled={status === 'PROCESSING'}
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              PDF Study Guide File
            </label>
            <div
              onClick={() => status !== 'PROCESSING' && fileInputRef.current?.click()}
              className="border border-dashed border-slate-300 hover:border-blue-500 rounded-lg p-6 text-center cursor-pointer bg-slate-50 transition-colors"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  setSelectedFile(file);
                  setError(null);
                  setStatus('WAITING');
                }}
              />
              <FileUp className="w-7 h-7 text-blue-700 mx-auto mb-2" aria-hidden="true" />
              {selectedFile ? (
                <div className="space-y-1">
                  <p className="text-sm font-medium text-slate-900 truncate max-w-sm mx-auto">
                    {selectedFile.name}
                  </p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB · Click to change file
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="text-sm font-medium text-slate-700">
                    Click to select a readable PDF study guide
                  </p>
                  <p className="text-xs text-slate-500">PDF format only · Up to 25 MB</p>
                </div>
              )}
            </div>
          </div>

          {error && (
            <div
              className="flex items-start gap-2.5 p-3.5 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg"
              role="alert"
            >
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={status === 'PROCESSING'}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 rounded-lg transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!selectedFile || status === 'PROCESSING'}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {status === 'PROCESSING' && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              )}
              <span>{status === 'PROCESSING' ? 'Extracting & Indexing...' : 'Validate & Index PDF'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
