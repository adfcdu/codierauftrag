/**
 * Embedded PDF fonts — phase 2 of the Roboto unification.
 *
 * The PDF previously used jsPDF's base-14 Helvetica (WinAnsi/CP1252), which
 * mangles every character outside Latin-1 (verified: Łukasz → Aukasz). This
 * module loads the subsetted static Roboto instances built by
 * scripts/build-fonts.py and registers them per jsPDF document, so the PDF
 * prints every character the form accepts (see client/src/generated/
 * fontCoverage.ts for the printable set).
 *
 * Lives in the lazy pdf/ chunk: the TTFs are fetched only when a PDF is
 * actually built (or pre-warmed from form/resolve.ts with the same URL
 * strings → same HTTP cache entries). jsPDF subsets the embedded fonts to
 * the used glyphs at save time (putOnlyUsedFonts, set in pdf.ts), so the
 * TTF size affects transfer only, not the resulting PDF size.
 */

import type { jsPDF } from 'jspdf';

/** jsPDF font id used for both styles. */
export const FONT_FAMILY = 'Roboto';

/** Root-relative like the @font-face URLs in coding.css; resolve.ts pre-warms
 *  these exact strings so the click path hits the HTTP cache. */
const REGULAR_URL = '/fonts/Roboto-Regular.subset.ttf';
const BOLD_URL = '/fonts/Roboto-Bold.subset.ttf';
const REGULAR_VFS = 'Roboto-Regular.subset.ttf';
const BOLD_VFS = 'Roboto-Bold.subset.ttf';

/**
 * Font metrics of the embedded subsets as em factors — verified against the
 * TTFs by `scripts/build-fonts.py check` (upm 2048, OS/2 sCapHeight 1456,
 * hhea descent −500). Replaces the previous Helvetica constants
 * (CAP_RATIO 0.7176, DESC_RATIO 0.207) in pdf.ts lineMetrics().
 */
export const CAP_RATIO = 1456 / 2048; // 0.7109375
export const DESC_RATIO = 500 / 2048; // 0.244140625

/** German user-facing failure when the font files cannot be loaded. */
export class FontLoadError extends Error {
  constructor(options?: { cause?: unknown }) {
    super(
      'Die Schriftdateien für den Codierauftrag konnten nicht geladen werden. ' +
        'Bitte lade die Seite neu und versuche es erneut.',
      options,
    );
    this.name = 'FontLoadError';
  }
}

/** Base64 payloads (without data-URL prefix) — test injection point. */
export interface FontDataOverride {
  regular: string;
  bold: string;
}

let cache: FontDataOverride | null = null;

/** Fetch one TTF as base64 (FileReader pattern like loadLogo in pdf.ts). */
async function fetchBase64(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const blob = await res.blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

/**
 * Register both Roboto styles on the document. Idempotent per session via a
 * module-level base64 cache (same pattern as the logo cache in pdf.ts).
 * Throws FontLoadError (German message) on any load/registration failure.
 */
export async function loadAppFonts(doc: jsPDF, override?: FontDataOverride): Promise<void> {
  try {
    const data = override ?? (cache ??= {
      regular: await fetchBase64(REGULAR_URL),
      bold: await fetchBase64(BOLD_URL),
    });
    doc.addFileToVFS(REGULAR_VFS, data.regular);
    doc.addFont(REGULAR_VFS, FONT_FAMILY, 'normal');
    doc.addFileToVFS(BOLD_VFS, data.bold);
    doc.addFont(BOLD_VFS, FONT_FAMILY, 'bold');
  } catch (err) {
    if (err instanceof FontLoadError) throw err;
    throw new FontLoadError({ cause: err });
  }
}

/** Central font setter — the single font touch point for all PDF text. */
export function setAppFont(doc: jsPDF, size: number, style: 'normal' | 'bold' = 'normal'): void {
  doc.setFont(FONT_FAMILY, style);
  doc.setFontSize(size);
}
