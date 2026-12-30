/**
 * EIN assembly, transliteration, barcode text. The EIN is the coding number
 * printed on the PDF; '0' is a rejected Hausnummer (never valid).
 */

import { CONFIG, barcodeKeepsUmlauts } from './configTypes.js';
import { TRANSLIT } from './translit.map.js';
import type { FormValues, StreetcodeState } from './values.js';

/** Transliterate accents/umlauts via the length-preserving accent map. */
export function translit(text: string): string {
  let out = '';
  for (const ch of text) {
    out += TRANSLIT[ch] ?? ch;
  }
  return out;
}

// ── Barcode mode rule (phase 3) ───────────────────────────────────────────────
// The coding device maps the German keyboard. Only directly reachable keys may
// stay raw in the barcode/EIN display; everything else is transliterated
// length-preserving via TRANSLIT. AltGr characters (€ @ ~ | [ ] { } \ ² ³ …)
// are deliberately NOT whitelisted (€ → E via TRANSLIT, plan decision).
const GERMAN_KEYBOARD_PUNCT = '^°!"§$%&/()=?`´*+ #\'.,;:-_<>';
const ASCII_LETTERS_DIGITS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 ';

/** Modus A (Code128/QR + UMLAUTE_IM_BARCODE): German keyboard incl. umlauts. */
export const RAW_CHARS_KEEP_UMLAUTS: ReadonlySet<string> = new Set(
  ASCII_LETTERS_DIGITS + 'ÄÖÜäöüß' + GERMAN_KEYBOARD_PUNCT,
);

/** Modus B (Code39/39ext or UMLAUTE_IM_BARCODE=false): ASCII keyboard only. */
export const RAW_CHARS_ASCII: ReadonlySet<string> = new Set(
  ASCII_LETTERS_DIGITS + GERMAN_KEYBOARD_PUNCT,
);

/** Raw whitelist of the ACTIVE barcode mode. */
function rawChars(): ReadonlySet<string> {
  return barcodeKeepsUmlauts() ? RAW_CHARS_KEEP_UMLAUTS : RAW_CHARS_ASCII;
}

/**
 * True when the char may appear in the EIN/barcode of the active mode: either
 * raw-whitelisted, or transliterable to a non-empty whitelisted char. TRANSLIT
 * maps to single ASCII letters; empty mappings (£→''') would break the fixed
 * EIN length and are therefore not device-ok.
 */
export function isDeviceChar(c: string): boolean {
  const raw = rawChars();
  if (raw.has(c)) return true;
  const mapped = TRANSLIT[c];
  return mapped !== undefined && mapped !== '' && raw.has(mapped);
}

/** True when every char of all given code strings is device-ok (active mode). */
export function codeCharsConform(...codes: string[]): boolean {
  for (const code of codes) {
    for (const ch of code) {
      if (!isDeviceChar(ch)) return false;
    }
  }
  return true;
}

const LETTER_RE = /^\p{L}$/u;

/**
 * Why an initial char is rejected, or null when acceptable: 'not-letter'
 * (no unicode letter) vs 'not-device' (letter the coding device cannot input
 * in the active mode, e.g. Greek/Cyrillic). Drives the German field messages
 * in values.ts validateField.
 */
export function initialProblem(c: string): 'not-letter' | 'not-device' | null {
  if (!LETTER_RE.test(c)) return 'not-letter';
  return isDeviceChar(c) ? null : 'not-device';
}

/**
 * Apply the active barcode mode to text: raw-whitelisted chars stay as-is,
 * everything else is transliterated length-preserving (Modus A keeps case;
 * Modus B uppercases like the rest of the EIN). Unmapped chars pass through
 * unchanged — the EIN validation (isEinValid/einPartsDeviceConform) rejects
 * them before a PDF can be generated, so they never reach a barcode.
 */
export function applyBarcodeMode(text: string): string {
  if (!barcodeKeepsUmlauts()) return translit(text).toUpperCase();
  const raw = rawChars();
  let out = '';
  for (const ch of text) {
    out += raw.has(ch) ? ch : (TRANSLIT[ch] ?? ch);
  }
  return out;
}

/**
 * One char per initial, always: 'ß'/'ẞ' stay 'ß' — toUpperCase() would expand
 * 'ß' to 'SS' and push the EIN past its fixed length. Everything else is
 * uppercased per char.
 */
function iniChar(c: string | undefined): string {
  if (c === 'ß' || c === 'ẞ') return 'ß';
  return (c ?? '').toUpperCase();
}

export interface EinParts {
  kz: string;
  subCode: string;
  str: string;
  hs: string;
  ini: string;
  jahr?: string;
}

export function einParts(values: FormValues, state: StreetcodeState, now: Date = new Date()): EinParts {
  const kz = state.city?.plateCode ?? '';
  const subCode = state.city?.subCode ?? '';
  const str = state.street?.code ?? '';
  const n = parseInt(values.hausnr, 10);
  const hs = n > 0 ? String(n % 1000).padStart(3, '0') : '?';
  const ini = iniChar(values.vorname[0]) + iniChar(values.nachname[0]);
  const parts: EinParts = { kz, subCode, str, hs, ini };
  if (CONFIG.inklusiveJahr) {
    // The EIN year is computed in the CONFIGURED timezone — never the visitor's
    // browser-local zone.
    parts.jahr = new Intl.DateTimeFormat('de-DE', { timeZone: CONFIG.zeitzone, year: '2-digit' })
      .format(now);
  }
  return parts;
}

export function einText(values: FormValues, state: StreetcodeState, now: Date = new Date()): string {
  const p = einParts(values, state, now);
  return p.kz + p.subCode + p.str + p.hs + p.ini + (CONFIG.inklusiveJahr ? (p.jahr ?? '') : '');
}

/** Letter check for both initials: unicode letter AND device-inputtable in the
 *  active barcode mode. The differentiated reason surfaces via initialProblem
 *  in the German field messages (values.ts validateField). */
export function initialsPassLetterCheck(values: FormValues): boolean {
  const ini = (values.vorname[0] ?? '') + (values.nachname[0] ?? '');
  for (const c of ini) {
    if (initialProblem(c) !== null) return false;
  }
  return true;
}

/** EIN validity — '0' as Hausnummer is explicitly rejected. All EIN parts
 *  (upstream codes + house number + initials + year) must be device-inputtable
 *  in the active mode: strict per product decision, an unmappable code char
 *  blocks PDF generation instead of silently producing an unreadable barcode. */
export function isEinValid(values: FormValues, state: StreetcodeState): boolean {
  return Boolean(
    state.city?.plateCode &&
      state.city?.subCode &&
      state.street?.code &&
      /^\d/.test(values.hausnr) &&
      values.hausnr !== '0' &&
      values.vorname &&
      values.nachname &&
      initialsPassLetterCheck(values) &&
      einPartsDeviceConform(einParts(values, state)),
  );
}

/** Every char of every EIN part must be device-ok in the active mode. The year
 *  (digits) always conforms; it is included for completeness. */
export function einPartsDeviceConform(parts: EinParts): boolean {
  return codeCharsConform(
    parts.kz,
    parts.subCode,
    parts.str,
    parts.hs,
    parts.ini,
    parts.jahr ?? '',
  );
}

/**
 * Barcode content + label — both identical: the label must show exactly what
 * the barcode encodes. The active mode rule decides what stays raw (German
 * keyboard whitelist, umlauts only in Modus A) and what is transliterated
 * length-preserving via TRANSLIT — never longer than the EIN itself.
 * Modus A raw chars are encoded by bwip-js via FNC4 (binarytext, Code 128)
 * resp. natively as UTF-8 (QR).
 * [content, label]
 */
export function barCodeTextAndLabel(
  values: FormValues,
  state: StreetcodeState,
  now: Date = new Date(),
): [string, string] {
  // Content and label are identical by construction: the label must show
  // exactly what the barcode encodes. The active mode rule (raw whitelist vs.
  // transliteration) applies to both — see applyBarcodeMode.
  const content = applyBarcodeMode(einText(values, state, now));
  return [content, content];
}

/**
 * EIN parts as displayed in the form EIN box and the PDF EIN row. The display
 * applies the same mode rule as the barcode content (applyBarcodeMode), so the
 * displayed EIN always matches the barcode in every mode. A brief note below
 * the EIN box explains the transliteration in Modus B (see einBoxNoteText).
 */
export function einDisplayParts(
  values: FormValues,
  state: StreetcodeState,
  now: Date = new Date(),
): EinParts {
  const parts = einParts(values, state, now);
  // The display applies the SAME mode rule as the barcode content, so the
  // displayed EIN equals the barcode content in every mode. (The manual-entry
  // warning in pdf.ts was removed in phase 3 — the deviation cannot occur.)
  const fold = (s: string): string => applyBarcodeMode(s);
  const displayed: EinParts = {
    kz: fold(parts.kz),
    subCode: fold(parts.subCode),
    str: fold(parts.str),
    hs: fold(parts.hs),
    ini: fold(parts.ini),
  };
  if (parts.jahr !== undefined) displayed.jahr = fold(parts.jahr);
  return displayed;
}

/** Displayed EIN text — assembly of einDisplayParts (what form + PDF show). */
export function einDisplayText(
  values: FormValues,
  state: StreetcodeState,
  now: Date = new Date(),
): string {
  const p = einDisplayParts(values, state, now);
  return p.kz + p.subCode + p.str + p.hs + p.ini + (CONFIG.inklusiveJahr ? (p.jahr ?? '') : '');
}

/**
 * Brief note for below the EIN box (PDF) when umlauts are NOT kept in the
 * barcode — the displayed EIN is transliterated like the barcode content, so
 * no manual entry at the coding device is needed. Null when umlauts are kept
 * (Code 128 + UMLAUTE_IM_BARCODE): the raw EIN is shown, no note.
 */
export function einBoxNoteText(): string | null {
  return barcodeKeepsUmlauts() ? null : 'Umlaute/Akzente werden nicht verwendet.';
}
