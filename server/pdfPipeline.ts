import fs from 'fs';
import crypto from 'crypto';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { getCentralConfig } from './config.ts';
import {
  getStudentPdfPath,
  readStudentGuides,
  readStudentSession,
  writeStudentGuides,
  writeStudentSession,
} from './storage.ts';
import type { StudyGuideDocument, StudyGuideSection, SystemStatus } from './types.ts';

const MAX_PDF_BYTES = 25 * 1024 * 1024; // 25 MB

export interface PdfPipelineResult {
  success: boolean;
  status: SystemStatus;
  document?: StudyGuideDocument;
  message: string;
  attemptsUsed: number;
}

function detectHeadingFromLines(lines: string[], fallbackHeading: string): string {
  for (const rawLine of lines.slice(0, 10)) {
    const line = rawLine.trim();
    if (line.length < 3 || line.length > 95) continue;
    if (
      /^(chapter|unit|module|section|topic|part|lesson)\s+\d+/i.test(line) ||
      /^\d+(\.\d+)*\s+[A-Z]/.test(line) ||
      (/^[A-Z][A-Z0-9\s:,\-&]{4,70}$/.test(line) && !/^\d+$/.test(line))
    ) {
      return line.replace(/\s+/g, ' ');
    }
  }
  return fallbackHeading;
}

function validatePdfBuffer(buffer: Buffer, originalName: string): void {
  if (!originalName.toLowerCase().endsWith('.pdf')) {
    throw new Error('Only PDF (.pdf) files are accepted.');
  }
  if (!buffer || buffer.length === 0) {
    throw new Error('The uploaded PDF file is empty.');
  }
  if (buffer.length > MAX_PDF_BYTES) {
    throw new Error('The uploaded PDF exceeds the 25 MB file size limit.');
  }
  const header = buffer.subarray(0, 8).toString('latin1');
  if (!header.includes('%PDF-')) {
    throw new Error('The uploaded file does not appear to be a valid PDF document.');
  }
}

async function extractPagesFromPdfBuffer(buffer: Buffer): Promise<{
  pageCount: number;
  sections: StudyGuideSection[];
  chapters: string[];
}> {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    verbosity: 0,
    useSystemFonts: true,
    disableFontFace: true,
  });

  const pdfDoc = await loadingTask.promise;
  const pageCount = pdfDoc.numPages;
  if (!pageCount || pageCount < 1) {
    throw new Error('The PDF contains zero readable pages.');
  }

  const sections: StudyGuideSection[] = [];
  const chapterSet = new Set<string>();
  let currentHeading = 'Introduction / General Overview';
  let totalAlphaChars = 0;

  for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const textContent = await page.getTextContent();

    // Group text items into readable lines using y-coordinate changes
    const lines: string[] = [];
    let currentLine = '';
    let lastY: number | null = null;

    for (const item of textContent.items) {
      if (!('str' in item)) continue;
      const textItem = item as { str: string; transform?: number[] };
      const y = textItem.transform ? Math.round(textItem.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = textItem.str;
      } else {
        currentLine += (currentLine && !currentLine.endsWith(' ') ? ' ' : '') + textItem.str;
      }
      lastY = y;
    }
    if (currentLine.trim()) lines.push(currentLine.trim());

    const pageText = lines.join('\n').replace(/[ \t]+/g, ' ').trim();
    const alphaCount = pageText.replace(/[^a-zA-Z0-9]/g, '').length;
    totalAlphaChars += alphaCount;

    if (pageText.length > 0) {
      const detected = detectHeadingFromLines(lines, currentHeading);
      currentHeading = detected;
      chapterSet.add(currentHeading);

      sections.push({
        sectionId: `SEC-${pageNum}`,
        chapterHeading: currentHeading,
        pageNumber: pageNum,
        text: pageText,
        wordCount: pageText.split(/\s+/).filter(Boolean).length,
      });
    }
  }

  await pdfDoc.cleanup();

  if (totalAlphaChars < 40 || sections.length === 0) {
    throw new Error(
      'This PDF appears to be scanned, image-only, encrypted, or has no extractable text. Please upload a readable, text-based PDF version of your study guide.'
    );
  }

  return {
    pageCount,
    sections,
    chapters: Array.from(chapterSet),
  };
}

export async function processUploadedStudyGuide(params: {
  studentId: string;
  originalName: string;
  subject: string;
  buffer: Buffer;
}): Promise<PdfPipelineResult> {
  const config = getCentralConfig();
  const maxRetries = config.maxRetries || 3;
  const documentId = `DOC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const cleanName = params.originalName.replace(/[^\w.\- ()]/g, '_').slice(0, 120);

  // Step 1: Receive and validate document
  try {
    validatePdfBuffer(params.buffer, cleanName);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'PDF validation failed.';
    return {
      success: false,
      status: 'NEEDS HUMAN',
      message: `${msg} Please provide a readable PDF study guide (R10).`,
      attemptsUsed: 1,
    };
  }

  // Step 2 & 3: Extract study material & organise knowledge (up to 3 retries)
  let lastError = 'Unknown PDF extraction error.';
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const extracted = await extractPagesFromPdfBuffer(params.buffer);

      // Save original PDF untouched (R12: never modify/overwrite original PDF)
      const pdfPath = getStudentPdfPath(params.studentId, documentId);
      fs.writeFileSync(pdfPath, params.buffer);
      try {
        // Mark PDF read-only on disk to reinforce immutability (R12)
        fs.chmodSync(pdfPath, 0o444);
      } catch {
        // ignore chmod errors on unsupported filesystems
      }

      const guide: StudyGuideDocument = {
        documentId,
        studentId: params.studentId,
        documentName: cleanName,
        subject: params.subject.trim() || 'General Studies',
        uploadedAt: new Date().toISOString(),
        fileSizeBytes: params.buffer.length,
        pageCount: extracted.pageCount,
        status: 'DONE',
        chapters: extracted.chapters,
        sections: extracted.sections,
        retryCount: attempt - 1,
      };

      const existing = readStudentGuides(params.studentId);
      existing.unshift(guide);
      writeStudentGuides(params.studentId, existing);

      // Update active study session memory
      const session = readStudentSession(params.studentId);
      session.activeDocumentId = guide.documentId;
      session.selectedSubject = guide.subject;
      session.currentRevisionTopic = guide.chapters[0] || '';
      writeStudentSession(params.studentId, session);

      return {
        success: true,
        status: 'DONE',
        document: guide,
        message: `Study guide "${cleanName}" validated and indexed (${extracted.pageCount} pages, ${extracted.chapters.length} chapters/topics).`,
        attemptsUsed: attempt,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'PDF extraction failed.';
      // If clearly a non-retryable format/scanned issue, still respect stop rules
      if (attempt === maxRetries) {
        return {
          success: false,
          status: 'NEEDS HUMAN',
          message: `After ${maxRetries} attempts, StudyMate could not extract readable text from "${cleanName}": ${lastError} Please upload a readable text-based PDF version (R10).`,
          attemptsUsed: attempt,
        };
      }
    }
  }

  return {
    success: false,
    status: 'ERROR',
    message: lastError,
    attemptsUsed: maxRetries,
  };
}
