/**
 * Report Parser Service
 * =====================
 * Bridge module maintaining full backwards-compatibility with existing callers.
 * Delegates all document extraction, OCR, and clinical regex processing to
 * clinicalExtractor.ts.
 */

import {
  extractClinicalReport,
  parseClinicalText as extractText,
  cleanOcrText,
  type ExtractedReportResult,
  type ExtractedParameterDetail,
} from './clinicalExtractor';

export type { ExtractedReportResult, ExtractedParameterDetail };
export { cleanOcrText };

/**
 * Backwards-compatible synchronous parser for extracted raw text
 */
export function parseClinicalText(rawText: string): ExtractedReportResult {
  return extractText(rawText);
}

/**
 * Backwards-compatible async file parser (handles PDF, JPG, PNG, and TXT)
 */
export async function parseReportFile(
  file: File,
  onProgress?: (progress: number, status: string) => void
): Promise<ExtractedReportResult> {
  const result = await extractClinicalReport(file, onProgress);
  // When the simulator is opened for a real patient from the portal, reports
  // uploaded inside it are also saved to that patient's record on the server.
  if (reportSyncHook.fn) {
    reportSyncHook.fn(file, result).catch((err) => console.warn('[reportParser] could not save report to the portal:', err));
  }
  return result;
}

/** Set by the portal's Clinical Workbench; null everywhere else. */
export const reportSyncHook: {
  fn: null | ((file: File, result: ExtractedReportResult) => Promise<void>);
} = { fn: null };
