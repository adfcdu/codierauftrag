/**
 * PDF layout (exact mm coordinates). jsPDF 4.x, A4 portrait, mm units;
 * barcodes rendered by bwip-js in this lazy chunk; client-side download
 * via doc.save.
 */

import { jsPDF } from 'jspdf';
import type { AppConfig } from '../configTypes.js';
import type { BikeEntry, FormValues, RahmennummerEntry, StreetcodeState } from '../values.js';
import {
  barCodeTextAndLabel,
  einBoxNoteText,
  einDisplayParts,
  einDisplayText,
} from '../ein.js';
import {
  carbonWarningText,
  emptyBike,
  filledRahmenNummern,
  MAX_RAHMENNUMMERN,
  pdfFeeLines,
  rahmenNummerText,
} from '../values.js';
import { encodeUrl } from '../qr.js';
import { renderEinCode, renderQrCode } from './barcodes.js';
import type { BarcodeDeps } from './barcodes.js';
import { CAP_RATIO, DESC_RATIO, FONT_FAMILY, loadAppFonts, setAppFont } from './font.js';
import type { FontDataOverride } from './font.js';

const LEFT_X = 9;
const RIGHT_X = 201;
const PAGEWIDTH = RIGHT_X - LEFT_X; // 192
const DATABOX_HEIGHT = 10;
const CHECKBOX_EDGE = 4.5; // Ja/Nein box edge (mm)
/** Data-box row top below a section header (mm). */
const HEADER_ROW_GAP = 6.6;
/** Value-baseline lift inside data boxes (mm). */
const VALUE_LIFT = 1;

/** A4 portrait page height (mm) — jsPDF format 'a4'. */
const PAGE_HEIGHT = 297;
/** Bottom margin below the technical footer cells — equal to the top margin
 *  above the QR-/CODIERAUFTRAG boxes (their top edge sits at y=10). */
const BOTTOM_MARGIN = 10;
/** Technical footer cells height (mm). */
const FOOTER_HEIGHT = 5;
/** Distance between the signature line and the footer cells (mm): signature
 *  line and footer always move as one unit. */
const SIGNATURE_FOOTER_GAP = 6;
/** Minimum room reserved in requiredTop between the data section and the
 *  carbon warning (mm). The warning is drawn vertically centered in the gap
 *  between data section and block top, so the actual gaps above/below are
 *  half of the remaining slack (never overlapping data or block). */
const WARNING_GAP_ABOVE = 2;
/** Minimum room reserved in requiredTop between the carbon warning and the
 *  block top (mm) — see WARNING_GAP_ABOVE. */
const WARNING_GAP_BELOW = 1;
/** Fixed standard top (mm) of the legal text and the right-column block —
 *  the position the legal text has on the ADFC copy with the carbon warning.
 *  Both start here on both copies; a long data section (incl. warning)
 *  pushes them down together (never overlapping), and the carbon warning
 *  is centered in the gap above this line. */
const LEGAL_TEXT_TOP = 179;

const PT_TO_MM = 25.4 / 72;
const CELL_HEIGHT_RATIO = 1.25; // line-box height per font size (layout choice, not a font metric)
/* CAP_RATIO / DESC_RATIO are imported from ./font.js (embedded Roboto metrics,
 * verified against the TTFs by scripts/build-fonts.py check). Previously
 * Helvetica: CAP_RATIO 0.7176, DESC_RATIO 0.207. */

/** One text line: height, per-font metrics. */
function lineMetrics(fontSizePt: number): { lh: number; cap: number; desc: number } {
  return {
    lh: fontSizePt * CELL_HEIGHT_RATIO * PT_TO_MM,
    cap: fontSizePt * CAP_RATIO * PT_TO_MM,
    desc: fontSizePt * DESC_RATIO * PT_TO_MM,
  };
}

/** EIN-Code-Spalte (1D-Barcode oder QR) in der rechten Spalte unter dem Logo:
 *  rechte Kante bündig mit dem Inhaltssatz (RIGHT_X), linke Kante 4,5 mm
 *  rechts des QR-Rahmens (endet x=136) — der Abstand dient zugleich als
 *  Quiet Zone, das bwip-js-PNG bringt keine eigene mit. */
const BARCODE_X = 140.5;
const BARCODE_W = RIGHT_X - BARCODE_X; // 60.5
/** Top edge of the EIN-code block in the right column (mm). */
const EIN_CODE_TOP = 41;
/** 1D barcode: bars band height (mm) inside the BARCODE_W×19 cell. */
const BARCODE_BAR_H = 15.5;
/** 1D barcode label size (pt) — embedded Roboto, drawn by this module. */
const BARCODE_LABEL_SIZE = 8;
/** Label line top (mm) — identical in every mode, directly under the code
 *  (1.5 mm below the 1D bar band, which ends at 56.5). */
const EIN_LABEL_TOP = 58;
/** QR mode (BARCODE_TYP=QR): the square EIN-QR grows UPWARD from the label —
 *  bottom at EIN_LABEL_TOP − 1.5 (same gap as the 1D bar band), top at y=33
 *  (the logo block ends ≈ y=31). When the umlaut warning fires it occupies
 *  y 33..39.2, so the QR top drops to EIN_CODE_TOP in that case (see
 *  umlautWarning in page()). */
const EIN_QR_TOP = 33;
const EIN_QR_BOTTOM = EIN_LABEL_TOP - 1.5; // 56.5
/**
 * Logo block scale: image (58.588×22 at 140,12) + logo text cell (35×8 at 163,25)
 * are scaled as ONE unit around the block origin, so the text stays attached to
 * the logo (lower right of the image). The umlaut warning sits right above the
 * 1D barcode (y 35–41) and only on the „Ausfertigung ADFC“ page, so the logo
 * block can use y 10–31.
 */
const LOGO_SCALE = 0.95;
/** Copy label of the customer sheet — the only page without the ADFC check boxes. */
const CUSTOMER_COPY_LABEL = 'Ausfertigung Kundin/Kunde';

export interface PdfInputs {
  values: FormValues;
  state: StreetcodeState;
}

/** Test injection points (production uses real URL/time/version). */
export interface PdfOverrides {
  /** QR code content (defaults to the generated reload URL with fragment) */
  qrUrl?: string;
  /** footer form base URL (defaults to location origin + path) */
  footerUrl?: string;
  /** PDF footer version cell (defaults to __APP_VERSION__) */
  version?: string;
  /** footer timestamp (defaults to now in the configured timezone, d.m.Y H:i:s) */
  timestamp?: string;
  /** logo image data URL (defaults to loading img/ADFC-logo-white.png) */
  logoDataUrl?: string;
  /** fixed "now" for the EIN year + default footer timestamp (tests) */
  now?: Date;
  barcodeDeps?: BarcodeDeps;
  /** Embedded font payloads as base64 (defaults to fetching the TTFs over HTTP);
   *  tests inject the committed subset files from disk. */
  fontData?: FontDataOverride;
}

export function footerTimestamp(zeitzone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('de-DE', {
    timeZone: zeitzone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(now);
  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('day')}.${get('month')}.${get('year')} ${get('hour')}:${get('minute')}:${get('second')}`;
}

/**
 * Filename-safe generation stamp `YYYY-MM-DD_HH-MM-SS` in the configured
 * timezone like the footer timestamp.
 */
export function pdfStamp(zeitzone: string, now: Date = new Date()): string {
  const stamp = footerTimestamp(zeitzone, now);
  const [date, time] = stamp.split(' ');
  return `${date.split('.').reverse().join('-')}_${time.replaceAll(':', '-')}`;
}

/**
 * Download file name with the current date and time:
 * `ADFC_Codierauftrag_YYYY-MM-DD_HH-MM-SS.pdf`.
 */
export function pdfFileName(zeitzone: string, now: Date = new Date()): string {
  return `ADFC_Codierauftrag_${pdfStamp(zeitzone, now)}.pdf`;
}

/**
 * PDF metadata title — the same generation stamp as the file name, but with
 * spaces instead of underscores: `ADFC Codierauftrag YYYY-MM-DD HH-MM-SS`.
 */
export function pdfTitle(zeitzone: string, now: Date = new Date()): string {
  return `ADFC Codierauftrag ${pdfStamp(zeitzone, now).replaceAll('_', ' ')}`;
}

/** Line height for a font size in points → mm. */
function lineHeightMm(fontSizePt: number): number {
  return fontSizePt * CELL_HEIGHT_RATIO * PT_TO_MM;
}

/** Load the ADFC logo as a data URL (cached). */
let logoCache: string | null = null;
async function loadLogo(override?: string): Promise<string> {
  if (override) return override;
  if (logoCache) return logoCache;
  const res = await fetch('img/ADFC-logo-white.png');
  const blob = await res.blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
  logoCache = dataUrl;
  return dataUrl;
}

export interface PdfBuildResult {
  doc: jsPDF;
  /** true when the QR capacity guard fell through to the QR-less page */
  qrOmitted: boolean;
}

/** Build the document (testable — does not download). */
export async function buildPdf(
  config: AppConfig,
  inputs: PdfInputs,
  overrides: PdfOverrides = {},
): Promise<PdfBuildResult> {
  const { values, state } = inputs;
  // putOnlyUsedFonts: jsPDF subsets the embedded TTFs to the used glyphs at save
  // time — the TTF size costs transfer only, not the resulting PDF size.
  const doc = new jsPDF({
    unit: 'mm',
    format: 'a4',
    orientation: 'portrait',
    compress: true,
    putOnlyUsedFonts: true,
  });
  const now = overrides.now ?? new Date();
  doc.setProperties({ title: pdfTitle(config.zeitzone, now), author: config.kreisVerband });
  await loadAppFonts(doc, overrides.fontData);

  const parts = einDisplayParts(values, state, now);
  const displayedEin = einDisplayText(values, state, now);
  const [barcodeContent, barcodeLabel] = barCodeTextAndLabel(values, state, now);
  // Die EIN ist die persönliche Nummer der Eigentümer*in (keine
  // Rad-Komponente) — alle Seitenpaare tragen dieselbe EIN und denselben
  // Barcode; die Rahmennummer unterscheidet die einzelnen Räder.
  // Pro Rad ein Seitenpaar (Ausfertigung ADFC + Kundin/Kunde); bei
  // PDF_NUR_EINE_SEITE eine Seite je Rad. Die Fahrraddaten (Anhänger-Pfad,
  // Gebührenrahmen, Carbon-Warnung, Rahmennummern) werden je Seite aus dem
  // eigenen BikeEntry abgeleitet — siehe page().
  const bikes = values.bikes.length > 0 ? values.bikes : [emptyBike()];

  const baseUrl =
    overrides.footerUrl ??
    (typeof location === 'undefined' ? '' : location.origin + location.pathname);
  const qrUrl = overrides.qrUrl ?? encodeUrl(baseUrl, values);
  const version = overrides.version ?? __APP_VERSION__;
  const timestamp = overrides.timestamp ?? footerTimestamp(config.zeitzone, now);
  const logoDataUrl = await loadLogo(overrides.logoDataUrl);

  const qr = renderQrCode(qrUrl, overrides.barcodeDeps);
  let qrOmitted = false;
  if (qr === null) qrOmitted = true; // capacity guard: page without QR image and QR note

  // ── cell/text helpers (valign M = centered; 1 mm left cell padding) ──

  function setFont(size: number, style: 'normal' | 'bold' = 'normal'): void {
    setAppFont(doc, size, style);
  }

  const PAD = 1; // horizontal cell padding

  /**
   * Cell(w,h,txt,…,align,…,valign) — the text baseline sits at
   *   valign M: y + (effH + cap)/2   (each line centered in a 1.25·fs line box)
   *   valign T: y + cap              (caps at the cell top)
   *   valign B: y + cellH − desc     (descender at the cell bottom)
   * with effH = max(h, 1.25·fs) in mm.
   */
  function cell(
    x: number,
    y: number,
    w: number,
    h: number,
    text: string,
    opts: {
      align?: 'L' | 'C' | 'R';
      border?: boolean;
      fill?: [number, number, number];
      fontSize: number;
      bold?: boolean;
      valign?: 'M' | 'T' | 'B';
      /** mm the valign-'B' baseline is raised inside the cell */
      lift?: number;
    },
  ): void {
    const { lh, cap, desc } = lineMetrics(opts.fontSize);
    const effH = Math.max(h, lh);
    if (opts.border || opts.fill) {
      if (opts.fill) {
        doc.setFillColor(opts.fill[0], opts.fill[1], opts.fill[2]);
      }
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.2);
      doc.rect(x, y, w, h, opts.border ? (opts.fill ? 'FD' : 'S') : 'F');
    }
    if (!text) return;
    setFont(opts.fontSize, opts.bold ? 'bold' : 'normal');
    const tx = opts.align === 'C' ? x + w / 2 : opts.align === 'R' ? x + w - PAD : x + PAD;
    const valign = opts.valign ?? 'M';
    const baseline =
      valign === 'T'
        ? y + cap
        : valign === 'B'
          ? y + Math.max(h, effH) - desc - (opts.lift ?? 0)
          : y + (effH + cap) / 2;
    doc.text(text, tx, baseline, {
      align: opts.align === 'C' ? 'center' : opts.align === 'R' ? 'right' : 'left',
      baseline: 'alphabetic',
    });
  }

  /** Multi-line cell line baseline: each line centered in its 1.25·fs line box. */
  function lineBaseline(lineTopY: number, fontSizePt: number): number {
    const { lh, cap } = lineMetrics(fontSizePt);
    return lineTopY + (lh + cap) / 2;
  }

  /** Justified text: word wrap at width, every line justified except the last. */
  function justifiedText(
    x: number,
    y: number,
    text: string,
    fontSize: number,
    width: number,
    style: 'normal' | 'bold' = 'normal',
  ): number {
    setFont(fontSize, style);
    const lh = lineHeightMm(fontSize);
    const lines = wrapLines(doc, text, width - 2); // horizontal cell padding on both sides
    let cy = y;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line !== '') {
        const isLast = i === lines.length - 1;
        drawJustifiedLine(doc, x + PAD, lineBaseline(cy, fontSize), line, width - 2, isLast);
      }
      cy += lh;
    }
    return cy - y;
  }

  /** Plain paragraph (left-aligned) at a fixed font size. */
  function plainText(x: number, y: number, text: string, fontSize: number, style: 'normal' | 'bold' = 'normal'): void {
    setFont(fontSize, style);
    doc.text(text, x + PAD, lineBaseline(y, fontSize), { baseline: 'alphabetic' });
  }

  function drawJustifiedLine(
    doc: jsPDF,
    x: number,
    baseline: number,
    line: string,
    maxWidth: number,
    isLast: boolean,
  ): void {
    const words = line.split(' ');
    if (isLast || words.length === 1) {
      doc.text(line, x, baseline, { baseline: 'alphabetic' });
      return;
    }
    // distribute the leftover width over the N−1 inter-word gaps
    const textWidth = doc.getTextWidth(words.join(' '));
    const gaps = words.length - 1;
    const extra = Math.max(0, maxWidth - textWidth) / gaps;
    let cx = x;
    for (const word of words) {
      doc.text(word, cx, baseline, { baseline: 'alphabetic' });
      cx += doc.getTextWidth(word) + doc.getTextWidth(' ') + extra;
    }
  }

  function wrapLines(doc: jsPDF, text: string, maxWidth: number): string[] {
    const paragraphs = text.split('\n');
    const lines: string[] = [];
    for (const paragraph of paragraphs) {
      if (paragraph === '') {
        lines.push('');
        continue;
      }
      let current = '';
      for (const word of paragraph.split(' ')) {
        const candidate = current === '' ? word : current + ' ' + word;
        if (current !== '' && doc.getTextWidth(candidate) > maxWidth) {
          lines.push(current);
          current = word;
        } else {
          current = candidate;
        }
      }
      lines.push(current);
    }
    return lines;
  }

  function pdfDataBoxHeader(
    y: number,
    header: string,
    boolLabel: string,
    boolValue: boolean,
    second?: { label: string; value: boolean },
  ): void {
    setFont(10, 'bold');
    doc.text(header, LEFT_X + PAD, lineBaseline(y, 10), { baseline: 'alphabetic' });
    if (second) {
      // second Ja/Nein pair left of the right-hand one, with the same
      // box/label rhythm (label cell + 3 → Ja box, + 6 → 'Ja', + 20 → Nein
      // box, + 6 → 'Nein'); the cell at x=56 leaves ~10 mm air between the
      // 'Nein' label and the right-hand pair's label
      const secondX = 56; // 30 mm label cell
      doc.text(second.label, secondX + 30 - PAD, lineBaseline(y, 10), { align: 'right', baseline: 'alphabetic' });
      cell(secondX + 33, y, CHECKBOX_EDGE, CHECKBOX_EDGE, second.value ? 'X' : '', { align: 'C', border: true, fontSize: 10 });
      setFont(10, 'normal');
      doc.text('Ja', secondX + 39, lineBaseline(y, 10), { baseline: 'alphabetic' });
      cell(secondX + 53, y, CHECKBOX_EDGE, CHECKBOX_EDGE, second.value ? '' : 'X', { align: 'C', border: true, fontSize: 10 });
      doc.text('Nein', secondX + 59, lineBaseline(y, 10), { baseline: 'alphabetic' });
      setFont(10, 'bold');
    }
    // right-aligned within a 30 mm MultiCell at x=130 (padding 1 mm)
    doc.text(boolLabel, 130 + 30 - PAD, lineBaseline(y, 10), { align: 'right', baseline: 'alphabetic' });
    // Ja/Nein boxes (y..y+4.5, centered on the label line); the extra
    // header-row gap keeps them clear of the data boxes.
    cell(163, y, CHECKBOX_EDGE, CHECKBOX_EDGE, boolValue ? 'X' : '', { align: 'C', border: true, fontSize: 10 });
    setFont(10, 'normal');
    doc.text('Ja', 168 + PAD, lineBaseline(y, 10), { baseline: 'alphabetic' });
    cell(183, y, CHECKBOX_EDGE, CHECKBOX_EDGE, boolValue ? '' : 'X', { align: 'C', border: true, fontSize: 10 });
    doc.text('Nein', 188 + PAD, lineBaseline(y, 10), { baseline: 'alphabetic' });
    // extra gap below the header row before the data boxes
    cursor = { x: LEFT_X, y: y + HEADER_ROW_GAP };
  }

  /** Sektionsüberschrift ohne Ja/Nein-Paar (Anhänger-Pfad): nur der fette
   *  Titel, der Cursor rückt wie bei pdfDataBoxHeader vor. */
  function pdfPlainHeader(y: number, header: string): void {
    setFont(10, 'bold');
    doc.text(header, LEFT_X + PAD, lineBaseline(y, 10), { baseline: 'alphabetic' });
    cursor = { x: LEFT_X, y: y + HEADER_ROW_GAP };
  }

  function pdfDataBox(width: number, label: string, value: string): void {
    let x = cursor.x;
    let y = cursor.y;
    if (x + width > RIGHT_X + 0.5) {
      x = LEFT_X;
      y += DATABOX_HEIGHT;
    }
    // label: 8 pt, valign 'T' at (x, y+0.7) — +0.51 mm line-box offset: the
    // line box sits below the cell top, the caps at +0.7+cap+0.51
    const labelMetrics = lineMetrics(8);
    setFont(8, 'normal');
    doc.text(label, x + PAD, y + 0.7 + labelMetrics.cap + 0.51, { baseline: 'alphabetic' });
    // char-based truncation to fit the box
    let text = value;
    setFont(11, 'normal');
    while (text && doc.getTextWidth(text) > width - 1) text = text.slice(0, -1);
    // value baseline lifted 1 mm off the box bottom
    cell(x, y, width, DATABOX_HEIGHT, text, {
      align: 'L',
      border: true,
      fontSize: 11,
      valign: 'B',
      lift: VALUE_LIFT,
    });
    cursor = { x: x + width, y };
  }

  /**
   * Rahmennummer-Block: EINE Box über die volle Zeilenbreite. Die Nummern
   * stehen als Fließtext hintereinander, mit „, “ getrennt; ist eine Zeile
   * voll, bricht der Text zwischen den Einträgen in die nächste Zeile um
   * („Nummer (Position)“ bleibt dabei zusammen) und die Box wächst um die
   * Zeilenhöhe nach unten. Das Label steht einmal oben (Metrik wie
   * pdfDataBox), die erste Textzeile auf der bisherigen Einzelwert-Baseline —
   * bei genau einem Eintrag ist das Bild identisch zu pdfDataBox.
   * Cursor-Konvention: cursor.y + DATABOX_HEIGHT = Boxunterkante, damit
   * legalShift die Sektionsunterkante korrekt liest.
   */
  function pdfRahmennummerBox(entries: RahmennummerEntry[]): void {
    if (entries.length === 0) return; // keine ausgefüllte Zeile → keine Box
    let x = cursor.x;
    let y = cursor.y;
    if (x + PAGEWIDTH > RIGHT_X + 0.5) {
      x = LEFT_X;
      y += DATABOX_HEIGHT;
    }
    // Fließtext zusammenstellen: Einträge mit „, “ verketten, umbrechen nur
    // zwischen Einträgen, wenn die Zeile voll ist; eine einzelne zu lange
    // Nummer wird wie in pdfDataBox zeichenweise gekürzt.
    setFont(11, 'normal');
    const maxWidth = PAGEWIDTH - 2 * PAD;
    const lines: string[] = [];
    let current = '';
    for (const entry of entries) {
      let text = rahmenNummerText(entry);
      while (text && doc.getTextWidth(text) > maxWidth) text = text.slice(0, -1);
      const candidate = current === '' ? text : `${current}, ${text}`;
      if (current !== '' && doc.getTextWidth(candidate) > maxWidth) {
        lines.push(current);
        current = text;
      } else {
        current = candidate;
      }
    }
    if (current !== '') lines.push(current);
    // Boxhöhe: eine Textzeile behält die bisherige Datenbox-Höhe (Bild bei
    // genau einem Eintrag unverändert), jede umgebrochene Zeile wächst um die
    // Zeilenhöhe — unter der letzten Zeile bleibt der VALUE_LIFT-Abstand.
    const valueMetrics = lineMetrics(11);
    const lineHeight = lineHeightMm(11);
    const height = DATABOX_HEIGHT + (lines.length - 1) * lineHeight;
    // ein Außenrahmen für den ganzen Bereich — cell() mit leerem Text
    // zeichnet nur den Rahmen, keine Innenlinien
    cell(x, y, PAGEWIDTH, height, '', { border: true, fontSize: 11 });
    // Label einmal oben — exakt die Metrik aus pdfDataBox
    const labelMetrics = lineMetrics(8);
    setFont(8, 'normal');
    doc.text('Rahmennummer (Anbringung):', x + PAD, y + 0.7 + labelMetrics.cap + 0.51, {
      baseline: 'alphabetic',
    });
    // Fließtext: erste Zeile auf der bisherigen Einzelwert-Baseline, jede
    // weitere um die Zeilenhöhe tiefer
    setFont(11, 'normal');
    const firstBaseline = y + DATABOX_HEIGHT - valueMetrics.desc - VALUE_LIFT;
    lines.forEach((line, i) => {
      doc.text(line, x + PAD, firstBaseline + i * lineHeight, { baseline: 'alphabetic' });
    });
    cursor = { x: x + PAGEWIDTH, y: y + height - DATABOX_HEIGHT };
  }

  let firstPageDrawn = false;
  function page(copyText: string, optimalLogoFontSize: number, bike: BikeEntry): void {
    // jsPDF starts with an empty page 1. The first page() call draws on the
    // existing page, later calls add new ones.
    if (firstPageDrawn) {
      doc.addPage(undefined, 'portrait');
    }
    firstPageDrawn = true;

    // Eigener Anhänger-Pfad je Rad: für die Anhängercodierung irrelevante
    // Felder (Radtyp, Rahmenform, Schaltung/Gänge sowie Pedelec/Carbon/Akku)
    // werden im Anhänger-PDF nicht abgedruckt.
    const trailer = bike.anhaenger;
    const orderTitle = trailer ? 'Auftrag zur Anhängercodierung' : 'Auftrag zur Fahrradcodierung';
    const contractGenitive = trailer ? 'Anhängers' : 'Fahrrades';
    const batteryOrEmpty =
      !trailer && config.zeigeAkku && config.codierKlebecodierung ? ' (optional auch den Akku)' : '';
    const legalSubject = trailer
      ? 'der von mir zur Codierung gebrachte Anhänger'
      : 'das von mir zur Codierung gebrachte Fahrrad';
    const legalObject = trailer ? 'mein Anhänger' : 'mein Fahrrad';
    const carbonWarning = carbonWarningText(config, bike);
    // Gedruckte Rahmennummern: nur Zeilen mit Inhalt, höchstens
    // MAX_RAHMENNUMMERN — das Formular erzwingt das Limit bereits, die Kappe
    // schützt das feste PDF-Layout zusätzlich bei handgestrickten QR-Werten.
    const rahmenEntries = filledRahmenNummern(bike).slice(0, MAX_RAHMENNUMMERN);

    // CODIERAUFTRAG box (first cell lands at the 10 mm margins)
    cell(10, 10, 72, 13, 'CODIERAUFTRAG', { align: 'C', border: true, fontSize: 18, bold: true });
    if (copyText) {
      cell(10, 23, 72, 8, copyText, {
        align: 'C',
        border: true,
        fill: [238, 127, 0],
        fontSize: 11,
        bold: true,
      });
    }

    // Nur auf der ADFC-Ausfertigung (bei PDF_NUR_EINE_SEITE ist die eine Seite
    // copyText='' und ebenfalls die ADFC-Seite — Konvention wie bei den ADFC-
    // Checkboxen: alles außer der Kunden-Ausfertigung): Warnung knapp über dem
    // EIN-Code, klein und umgebrochen in der rechten Spalte (y 33..39.2).
    // Feuert nur noch bei Abweichung Anzeige ≠ Barcode-Inhalt — nach der
    // Display-Transliteration (einDisplayParts) ist das nur noch bei
    // behaltenen Umlauten mit Zeichen außerhalb Latin-1 möglich (z. B.
    // Initialen wie „Ā" mit Transliterations-Eintrag); bei deaktivierten
    // Umlauten ist Anzeige == Barcode-Inhalt und stattdessen steht der
    // Hinweis unter dem EIN-Kasten (siehe unten). Die Bedingung steuert
    // außerdem die QR-Oberkante unten (Warnung belegt den Platz über y=41).
    const umlautWarning = copyText !== CUSTOMER_COPY_LABEL && displayedEin !== barcodeLabel;
    if (umlautWarning) {
      // gleiche Warn-Rot wie die Seite (#b3261e) — satter als RGB-Rot
      doc.setTextColor(179, 38, 30);
      justifiedText(
        BARCODE_X,
        33,
        'Umlaute/Akzente nicht im Barcode enthalten - Code manuell am Codiergerät eingeben!',
        7,
        BARCODE_W,
      );
      doc.setTextColor(0, 0, 0);
    }

    // EIN value row at y=34 (values above, labels below — do not swap); 3 mm unter
    // dem Kopie-Label (endet y=31) — nach oben gerückt (war y=37), damit unter der
    // Labelzeile Platz für beide Hinweise bleibt (Umlaut-Hinweis + QR-Hinweis mit
    // Pfeil). Die alte Warnzeile, die hier früher stand, ist in die rechte Spalte
    // über den Barcode gewandert. Zellen zeigen einDisplayParts: roh bei behaltenen
    // Umlauten, sonst transliteriert wie der Barcode-Inhalt.
    cell(10, 34, 13, 7, parts.kz, { align: 'C', border: true, fontSize: 12 });
    cell(23, 34, 12, 7, parts.subCode, { align: 'C', border: true, fontSize: 12 });
    cell(35, 34, 16, 7, parts.str, { align: 'C', border: true, fontSize: 12 });
    cell(51, 34, 12, 7, parts.hs, { align: 'C', border: true, fontSize: 12 });
    cell(63, 34, 10, 7, parts.ini, { align: 'C', border: true, fontSize: 12 });
    if (config.inklusiveJahr) {
      cell(73, 34, 9, 7, parts.jahr ?? '', { align: 'C', border: true, fontSize: 12 });
    }
    // label row below at y=41 (gray fill, 5 mm cells)
    const labels: Array<[string, number]> = [
      ['Kennz', 13],
      ['AGS', 12],
      ['Straße', 16],
      ['HNr', 12],
      ['Ini', 10],
    ];
    if (config.inklusiveJahr) labels.push(['Jahr', 9]);
    let lx = 10;
    for (const [label, w] of labels) {
      cell(lx, 41, w, 5, label, { align: 'C', border: true, fill: [192, 192, 192], fontSize: 7 });
      lx += w;
    }

    // Kurzer Hinweis UNTER dem EIN-Kasten, wenn Umlaute nicht im Barcode
    // verwendet werden — nur auf der ADFC-Ausfertigung (gleiche Kopien-Bedingung
    // wie die Warnung oben): die angezeigte EIN ist dann wie der Barcode-Inhalt
    // transliteriert, die manuelle Eingabe-Warnung entfällt in diesem Modus
    // komplett. Platz: Labelzeile endet y=46, Hinweis bei y=48 (2 mm Luft),
    // QR-Hinweis beginnt y=53 — dazwischen passen die 6-pt-Zeile (2,65 mm) und
    // ~2,4 mm Abstand (Glyphen-Abstand ~3,2 mm).
    const einNote = einBoxNoteText();
    if (einNote && copyText !== CUSTOMER_COPY_LABEL) {
      justifiedText(LEFT_X, 48, einNote, 6, 64);
    }

    // QR note + QR code — both omitted when the capacity guard falls through.
    // The note runs at 8 pt in a narrowed 64 mm column (wraps to two lines);
    // the strip freed on the right holds a subtle arrow pointing at the QR
    // frame: thin 0.3 mm shaft, small head, tip 4 mm left of the frame (x=85).
    // The arrow is vertically centered on the whole note block (justifiedText
    // returns the block height), so it stays right of the block however many
    // lines the note wraps to.
    if (!qrOmitted) {
      const noteHeight = justifiedText(
        LEFT_X,
        53,
        'QR-Code scannen, um Daten zu korrigieren oder wiederzuverwenden.',
        8,
        64,
      );
      const arrowY = 53 + noteHeight / 2;
      const arrowTailX = LEFT_X + 64 + 2; // 2 mm right of the note block
      const arrowTipX = 81; // 4 mm left of the QR frame (x=85)
      const arrowHeadLen = 2.5;
      const arrowHalfH = 0.9;
      doc.setDrawColor(0, 0, 0);
      doc.setFillColor(0, 0, 0);
      doc.setLineWidth(0.3);
      doc.line(arrowTailX, arrowY, arrowTipX - arrowHeadLen, arrowY);
      doc.triangle(
        arrowTipX - arrowHeadLen,
        arrowY - arrowHalfH,
        arrowTipX - arrowHeadLen,
        arrowY + arrowHalfH,
        arrowTipX,
        arrowY,
        'F',
      );
      // the padded canvas (symbol + 4-module quiet zone) fills the 51×51 cell;
      // the quiet zone becomes 4·51/(n+8) ≈ 2.4 mm
      doc.addImage(qr!.dataUrl, 'PNG', 85, 10, 51, 51);
      // black frame around the QR cell (stroked rect, lw 0.2)
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.2);
      doc.rect(85, 10, 51, 51);
    }

    // Logo-Block (Bild + Logotext als Einheit) skaliert auf LOGO_SCALE, in der rechten
    // Spalte zentriert (Barcode-Spalte x 140.5..201, Breite 60.5 → Block-X ≈ 140.65):
    // Bild 58.588×22, Textzelle 35×8 mit Offset (23,13) relativ zum Bild — wie im
    // Originallayout, nur kleiner, damit darunter der Umlaut-Hinweis Platz hat.
    // Reine Box-Zentrierung wirkt verschoben nach rechts: Der Schwerpunkt des
    // Bildinhalts liegt ~2.39 mm rechts der Bildmitte (dunkles „adfc“-Wortzeichen
    // vs. hellem Kreis, gemessen im PNG) — den Block um diesen Anteil (skaliert)
    // nach links schieben, damit er optisch über dem Barcode zentriert ist.
    const logoX = BARCODE_X + (BARCODE_W - 58.588 * LOGO_SCALE) / 2 - 2.39 * LOGO_SCALE;
    doc.addImage(logoDataUrl, 'PNG', logoX, 10, 58.588 * LOGO_SCALE, 22 * LOGO_SCALE);
    setFont(optimalLogoFontSize, 'normal');
    doc.setTextColor(15, 75, 124);
    const logoTextX = logoX + 23 * LOGO_SCALE;
    const logoTextY = 10 + 13 * LOGO_SCALE;
    const logoTextH = 8 * LOGO_SCALE;
    const logoMetrics = lineMetrics(optimalLogoFontSize);
    doc.text(config.logoText, logoTextX + PAD, logoTextY + (Math.max(logoTextH, logoMetrics.lh) + logoMetrics.cap) / 2, {
      baseline: 'alphabetic',
    });
    doc.setTextColor(0, 0, 0);

    // EIN code at (BARCODE_X,EIN_CODE_TOP): the oversampled PNG scales into
    // the cell; the right edge is flush with the content margin (RIGHT_X =
    // 201 → 9 mm paper margin like every other element), the left edge keeps
    // 4.5 mm distance to the QR frame right edge (x=136) — that gap is the
    // scanner quiet zone, the bwip-js PNG has none of its own.
    // BARCODE_TYP=QR replaces the 1D bars with a QR of the same EIN string:
    // square, centered in the cell, growing upward from the label into the
    // free space below the logo (top drops to EIN_CODE_TOP when the umlaut
    // warning occupies y 33..39.2).
    // bwip-js renders the bars only; the label is drawn by jsPDF in the embedded
    // Roboto (8 pt) — bwip-js cannot use it: its text engine knows the built-in
    // OCR fonts or a TTF registered via loadFont, while this label goes through
    // jsPDF's text API with the font registered by ./font.js.
    const qrMode = config.barcodeTyp === 'qr';
    const einCodeDataUrl = renderEinCode(config, barcodeContent, overrides.barcodeDeps);
    if (einCodeDataUrl) {
      if (qrMode) {
        const qrTop = umlautWarning ? EIN_CODE_TOP : EIN_QR_TOP;
        const qrSize = EIN_QR_BOTTOM - qrTop;
        doc.addImage(
          einCodeDataUrl,
          'PNG',
          BARCODE_X + (BARCODE_W - qrSize) / 2,
          qrTop,
          qrSize,
          qrSize,
        );
      } else {
        doc.addImage(einCodeDataUrl, 'PNG', BARCODE_X, EIN_CODE_TOP, BARCODE_W, BARCODE_BAR_H);
      }
    }
    // label: Roboto 8, justified across the EIN-code cell — exakt der kodierte
    // Inhalt (AO bei ASCII-Fold, ÄÖ bei FNC4 bzw. UTF-8 im QR). Eigenes Label,
    // weil bwip-js nur Balken malt. Zeilen-Top y=58 in jedem Modus: 1.5 mm
    // Abstand unter dem Code (1D-Balkenband endet y=56.5, QR-Unterkante ebenso).
    setFont(BARCODE_LABEL_SIZE);
    const labelChars = [...barcodeContent];
    const charWidths = labelChars.map((ch) => doc.getTextWidth(ch));
    const labelTextWidth = charWidths.reduce((sum, w) => sum + w, 0);
    const labelGap =
      labelChars.length > 1 ? (BARCODE_W - labelTextWidth) / (labelChars.length - 1) : 0;
    let labelX =
      labelChars.length > 1 ? BARCODE_X : BARCODE_X + (BARCODE_W - labelTextWidth) / 2;
    const labelBaseline = lineBaseline(EIN_LABEL_TOP, BARCODE_LABEL_SIZE);
    for (let i = 0; i < labelChars.length; i++) {
      if (labelChars[i] !== ' ') {
        doc.text(labelChars[i], labelX, labelBaseline, { baseline: 'alphabetic' });
      }
      labelX += charWidths[i] + labelGap;
    }

    // order text + contract sentence
    plainText(LEFT_X, 67, orderTitle, 14, 'bold');
    justifiedText(
      LEFT_X,
      74,
      'Hiermit beauftrage ich den Allgemeinen Deutschen Fahrrad-Club (ADFC), ' +
        config.kreisVerband +
        ', den Rahmen meines ' +
        contractGenitive +
        batteryOrEmpty +
        ' mit einer persönlichen Codenummer zu versehen.',
      10,
      PAGEWIDTH,
    );

    // owner section (shared by both paths)
    pdfDataBoxHeader(88, 'Eigentümer*in:', 'ADFC-Mitglied:', values.mitglied);
    pdfDataBox(PAGEWIDTH, 'Nachname, Vorname:', `${values.nachname}, ${values.vorname}`);
    pdfDataBox(PAGEWIDTH, 'Anschrift:', `${values.strasse} ${values.hausnr}, ${values.ort}`);

    if (trailer) {
      // Anhänger-Pfad: nur die relevanten Felder — Marke, Modell, Farbe und
      // der Rahmennummer-Block (eine mitwachsende Box), die codiert werden.
      // Radtyp, Rahmenform, Schaltung/Gänge und die Pedelec/Carbon/Akku-
      // Checkboxen entfallen.
      pdfPlainHeader(118, 'Anhänger:');
      // drei gleich breite Felder über die volle Zeilenbreite — bündig mit
      // dem Rahmennummer-Block darunter
      pdfDataBox(PAGEWIDTH / 3, 'Marke:', bike.marke);
      pdfDataBox(PAGEWIDTH / 3, 'Modell:', bike.modell);
      pdfDataBox(PAGEWIDTH / 3, 'Farbe:', bike.farbe);
      pdfRahmennummerBox(rahmenEntries);
    } else {
      // Fahrrad-Pfad — Zeilenordnung: 1. Marke/Modell/Farbe, 2. Typ/Rahmenform/
      // Schaltung, darunter der Rahmennummer-Block (eine mitwachsende Box).
      pdfDataBoxHeader(
        118,
        'Fahrrad:',
        'Pedelec/E-Bike:',
        bike.ebike,
        config.zeigeCarbonRahmen ? { label: 'Carbon-Rahmen:', value: bike.carbonRahmen } : undefined,
      );
      pdfDataBox(PAGEWIDTH / 3, 'Marke:', bike.marke);
      pdfDataBox(PAGEWIDTH / 3, 'Modell:', bike.modell);
      pdfDataBox(PAGEWIDTH / 3, 'Farbe:', bike.farbe);
      pdfDataBox(PAGEWIDTH / 3, 'Typ:', bike.typ);
      pdfDataBox(PAGEWIDTH / 3, 'Rahmenform:', bike.art);
      pdfDataBox(
        PAGEWIDTH / 3,
        'Schaltung:',
        (bike.anzGaenge ? `${bike.anzGaenge} Gang ` : '') + bike.schaltung,
      );
      pdfRahmennummerBox(rahmenEntries);
    }

    // Geometrie des rechten Blocks vorab: Der Rechtstext aligns seine
    // Oberkante mit der ersten Box des Blocks (Prüfrahmen auf der
    // ADFC-Ausfertigung, Gebührenrahmen auf der Kundenkopie). Rechtstext und
    // Block beginnen fix bei LEGAL_TEXT_TOP (179 mm) — auf beiden
    // Ausfertigungen, damit der Rechtstext der Kundenkopie dort steht, wo er
    // mit Carbon-Hinweis stünde. Ein langer Datenblock schiebt beide
    // gemeinsam nach unten (requiredTop, nie überlappend). Die Carbon-Warnung
    // steht vertikal mittig in der Lücke über der 179-mm-Linie; ihr Platz ist
    // in requiredTop schon eingerechnet, sodass sie den Datenblock
    // nie überlappt. Cursor-Konvention: cursor.y + DATABOX_HEIGHT =
    // Unterkante des Datenblocks.
    const adfcCopy = copyText !== CUSTOMER_COPY_LABEL;
    const BOX_GAP = 2; // vertical gap between the block's frames (mm)
    const BOX_PAD_V = 1.5; // top/bottom padding inside each frame (mm)
    const CHECK_ROW_PITCH = 7; // vertical pitch of the check rows (mm)
    const lh12 = lineHeightMm(12);
    const feeWidth = RIGHT_X - 122 - 2 * PAD;
    // Carbon-Warnung vorab umbrechen (10 pt bold wie beim Zeichnen), damit
    // blockTop ihren Platz oberhalb des Blocks schon einrechnet
    let warningLines: string[] = [];
    if (adfcCopy && carbonWarning) {
      setFont(10, 'bold');
      warningLines = wrapLines(doc, carbonWarning, feeWidth);
    }
    const warningRoom =
      warningLines.length > 0
        ? warningLines.length * lineHeightMm(10) + WARNING_GAP_BELOW
        : 0;
    // Reihen im Prüfrahmen: Ausweis immer, Mitgliedsausweis nur bei aktivem
    // Mitglied-Toggle, Eigentumsnachweis per Config — nur auf der ADFC-
    // Ausfertigung (Kundenausfertigung bleibt ohne Kästchen)
    const idRows = adfcCopy
      ? 1 + (values.mitglied ? 1 : 0) + (config.zeigeEigentumsnachweis ? 1 : 0)
      : 0;
    const idCheckHeight =
      idRows > 0 ? (idRows - 1) * CHECK_ROW_PITCH + lh12 + 2 * BOX_PAD_V : 0;
    // Gebührenrahmen vorab vermessen (12 pt wie beim Zeichnen). Lange
    // Methoden-Zeilen brechen an der Rahmenbreite um, der Rahmen wächst mit
    // der umgebrochenen Zeilenzahl. Je Seite die Gebühr des eigenen Rads.
    const feeLines = pdfFeeLines(config, values.mitglied, bike);
    setFont(12, 'normal');
    const drawnLines = feeLines.flatMap((line) => doc.splitTextToSize(line, feeWidth));
    const feeHeight = drawnLines.length * lh12;
    const frameHeight = feeHeight + 2 * BOX_PAD_V;
    // Zahlungsbox: nur ADFC-Ausfertigung, nur mit Preisen und mindestens
    // einer Zahlart — Titelzeile plus eine Zeile je Zahlart
    const hasPayment =
      adfcCopy && config.zeigePreise && (config.zeigeBarzahlung || config.zeigeKartenzahlung);
    const methodRows = hasPayment
      ? (config.zeigeBarzahlung ? 1 : 0) + (config.zeigeKartenzahlung ? 1 : 0)
      : 0;
    const paymentHeight = hasPayment ? 5.5 + (methodRows - 1) * 5 + lh12 + 2 * BOX_PAD_V : 0;
    // legalShift nur noch für Footer/Unterschriften (defensiv): Mit dem Limit
    // von MAX_RAHMENNUMMERN Einträgen endet der Datenblock bei max. 174,0 mm,
    // legalShift ist damit derzeit immer 0.
    const legalShift = Math.max(0, cursor.y + DATABOX_HEIGHT + 4 - 179);
    // Unterschriftenlinien und technischer Footer als EINE Einheit am
    // Seitenende: Die Unterkante der Footer-Zellen hält BOTTOM_MARGIN Abstand
    // zur Seitenkante — genau so groß wie der Rand oben über den QR-/
    // CODIERAUFTRAG-Boxen (deren Oberkante bei y=10 liegt). Die
    // Unterschriftenlinie behält ihren Abstand SIGNATURE_FOOTER_GAP über dem
    // Footer; beide rücken um legalShift gemeinsam nach unten (mit dem
    // Rahmennummer-Zeilen-Limit ist legalShift derzeit immer 0, der untere
    // Rand bleibt also exakt BOTTOM_MARGIN).
    const footerY = PAGE_HEIGHT - BOTTOM_MARGIN - FOOTER_HEIGHT + legalShift;
    const signatureY = footerY - SIGNATURE_FOOTER_GAP;
    // Rechtstext und Block fix bei LEGAL_TEXT_TOP; ein langer Datenblock
    // schiebt beide gemeinsam nach unten (requiredTop, nie überlappend).
    // Über der Carbon-Warnung gilt der engere WARNING_GAP_ABOVE statt der
    // 4 mm des Standardabstands Datenblock → Block (ohne Warnung).
    const dataBottom = cursor.y + DATABOX_HEIGHT;
    const dataGap = warningRoom > 0 ? WARNING_GAP_ABOVE : 4;
    const requiredTop = dataBottom + dataGap + warningRoom;
    const blockTop = Math.max(LEGAL_TEXT_TOP, requiredTop);
    const feeTop = blockTop + (idCheckHeight > 0 ? idCheckHeight + BOX_GAP : 0);

    // Rechtstext: Oberkante bündig mit der ersten Box des rechten Blocks
    // (blockTop = fix LEGAL_TEXT_TOP, bei langem Datenblock nach unten
    // geschoben) — auf beiden Ausfertigungen oben aligned. Der zweite
    // Absatz behält seinen bisherigen Abstand von 22 mm.
    // legal texts (verbatim — including the double space after "dass")
    justifiedText(
      LEFT_X,
      blockTop,
      `Ich versichere, dass  ${legalSubject} mein Eigentum ist. Ich bin damit einverstanden, dass ${legalObject} durch den ADFC codiert wird. Obige Daten sind korrekt erfasst.`,
      10,
      100,
    );
    if (copyText) {
      justifiedText(
        LEFT_X,
        blockTop + 22,
        'Ich stimme zu, dass meine Daten in diesem Formular zur Erfüllung gesetzlicher Fristen ( § 257 HGB, § 147 AO etc.) 10 Jahre aufbewahrt und nach Ablauf dieser Frist ordnungsgemäß vernichtet werden. Die Daten werden nicht für andere Zwecke verwendet.',
        10,
        100,
      );
    }

    // Unterschriftenlinien (footerY/signatureY oben berechnet)
    setFont(8, 'normal');
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.2);
    doc.line(9, signatureY, 45, signatureY);
    doc.line(45, signatureY, 113, signatureY);
    doc.line(120, signatureY, RIGHT_X, signatureY);
    doc.text('Ort, Datum', 9 + PAD, lineBaseline(signatureY, 8), { baseline: 'alphabetic' });
    doc.text('Unterschrift Kundin/Kunde', 45 + PAD, lineBaseline(signatureY, 8), { baseline: 'alphabetic' });
    doc.text('Unterschrift/Stempel ADFC', 120 + PAD, lineBaseline(signatureY, 8), { baseline: 'alphabetic' });

    // Right-column block, top→bottom on the ADFC copy: carbon warning, then
    // the ID/membership/proof-of-ownership check box, then the fee frame
    // ('Gebühr:'), then the payment box. Geometry (blockTop, feeTop, …) is
    // computed above, before the legal texts, which align their top with the
    // first box. All frames share the same vertical gap (BOX_GAP) and the
    // same top/bottom padding (BOX_PAD_V) — frame heights are content + 2·pad.
    // The block and the legal text start at the fixed LEGAL_TEXT_TOP (179 mm);
    // a long data section pushes both down together. The customer sheet
    // carries no check boxes and no warning — its fee frame is the first box
    // and starts at blockTop.

    // fee block, frame drawn separately at (122, feeTop) — the lines mirror
    // the page price bar: fee + member status, coding method per item,
    // extra-label price, VAT. Measured above (drawnLines, frameHeight):
    // long method lines wrap at the frame width, the frame grows with the
    // wrapped line count and the payment box underneath follows it.
    setFont(12, 'normal');
    let fy = feeTop + BOX_PAD_V;
    for (const line of drawnLines) {
      doc.text(line, 122 + PAD, lineBaseline(fy, 12), { baseline: 'alphabetic' });
      fy += lh12;
    }
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.2);
    doc.rect(122, feeTop, RIGHT_X - 122, frameHeight);

    // carbon warning — ADFC copy only, like the ADFC check boxes (the
    // customer sheet stays free of it). Red is the page warning red
    // (#b3261e). It is vertically centered in the gap between the data
    // section and the block top, so the whitespace above and below is
    // balanced; requiredTop reserves enough room that it never overlaps
    // the data section or the block.
    if (warningLines.length > 0) {
      setFont(10, 'bold');
      const warningLh = lineHeightMm(10);
      const warningHeight = warningLines.length * warningLh;
      let wy = dataBottom + (blockTop - dataBottom - warningHeight) / 2;
      doc.setTextColor(179, 38, 30);
      for (const line of warningLines) {
        doc.text(line, 122 + PAD, lineBaseline(wy, 10), { baseline: 'alphabetic' });
        wy += warningLh;
      }
      doc.setTextColor(0, 0, 0);
    }

    // ADFC check boxes — only the ADFC copy carries them; the customer sheet
    // stays blank. Top→bottom: ID + membership + proof-of-ownership check
    // (above the fee frame), then 'Betrag erhalten durch' (below the fee frame).
    if (adfcCopy) {
      setFont(12, 'normal');
      // The check rows share one frame at the very top of the block; rows at
      // CHECK_ROW_PITCH after the top padding, circle per row. Order: Ausweis,
      // Mitgliedsausweis (only with the member toggle active), Eigentumsnachweis
      // (per config) — the frame height above grows with the row count.
      const idCheckPos = blockTop;
      doc.rect(122, idCheckPos, RIGHT_X - 122, idCheckHeight);
      let rowY = idCheckPos + BOX_PAD_V;
      const checkRow = (label: string): void => {
        doc.text(label, 129 + PAD, lineBaseline(rowY, 12), { baseline: 'alphabetic' });
        doc.circle(126, rowY + 2.8, 2);
        rowY += CHECK_ROW_PITCH;
      };
      checkRow('Ausweis überprüft');
      if (values.mitglied) checkRow('Mitgliedsausweis überprüft');
      if (config.zeigeEigentumsnachweis) checkRow('Eigentumsnachweis überprüft');
      // payment box (prices AND (bar OR card)) — directly below the fee frame;
      // title row plus one row per payment method after the top padding
      if (hasPayment) {
        const paymentTop = feeTop + frameHeight + BOX_GAP;
        doc.rect(122, paymentTop, RIGHT_X - 122, paymentHeight);
        const titleRow = paymentTop + BOX_PAD_V;
        doc.text('Betrag erhalten durch', 122 + PAD, lineBaseline(titleRow, 12), {
          baseline: 'alphabetic',
        });
        let mRow = titleRow + 5.5;
        if (config.zeigeBarzahlung) {
          doc.circle(126, mRow + 2.8, 2);
          doc.text('Barzahlung', 129 + PAD, lineBaseline(mRow, 12), {
            baseline: 'alphabetic',
          });
          mRow += 5;
        }
        if (config.zeigeKartenzahlung) {
          doc.circle(126, mRow + 2.8, 2);
          doc.text('Kartenzahlung', 129 + PAD, lineBaseline(mRow, 12), {
            baseline: 'alphabetic',
          });
        }
      }
    }

    // footer (bordered cells, centered) — position footerY computed above,
    // together with the signature lines
    setFont(6, 'normal');
    const footerCells: Array<[string, number]> = [
      [`codierauftrag V${version}`, PAGEWIDTH * 0.12],
      [config.kreisVerband, PAGEWIDTH * 0.15],
      [config.kvWebUrl, PAGEWIDTH * 0.23],
      [baseUrl, PAGEWIDTH * 0.38],
      [timestamp, PAGEWIDTH * 0.12],
    ];
    let fx = LEFT_X;
    for (const [text, w] of footerCells) {
      cell(fx, footerY, w, FOOTER_HEIGHT, text, { align: 'C', border: true, fontSize: 6 });
      fx += w;
    }
  }

  let cursor = { x: LEFT_X, y: 0 };

  const optimalLogoFontSize = optimizeFontsize(doc, config.logoText, 35 * LOGO_SCALE, 0.5, 6, 20);

  if (config.pdfNurEineSeite) {
    for (const bike of bikes) page('', optimalLogoFontSize, bike);
  } else {
    // Seitenpaar je Rad: Ausfertigung ADFC + Ausfertigung Kundin/Kunde.
    for (const bike of bikes) {
      page('Ausfertigung ADFC', optimalLogoFontSize, bike);
      page(CUSTOMER_COPY_LABEL, optimalLogoFontSize, bike);
    }
  }

  return { doc, qrOmitted };
}

/** Fit a text into targetWidth via a Roboto-metrics binary search. */
export function optimizeFontsize(
  doc: jsPDF,
  text: string,
  targetWidth = 35,
  tol = 0.5,
  min = 6,
  max = 20,
): number {
  doc.setFont(FONT_FAMILY, 'normal');
  if (textWidthAt(doc, text, min) >= targetWidth - tol) return min;
  if (textWidthAt(doc, text, max) <= targetWidth + tol) return max;
  let lo = min;
  let hi = max;
  let pivot = max;
  let w = 0;
  do {
    pivot = (lo + hi) / 2;
    w = textWidthAt(doc, text, pivot);
    if (w > targetWidth) hi = pivot;
    else lo = pivot;
  } while (Math.abs(w - targetWidth) > tol && hi - lo > 0.25);
  return pivot;
}

function textWidthAt(doc: jsPDF, text: string, fontSize: number): number {
  const previous = doc.getFontSize();
  doc.setFontSize(fontSize);
  const width = doc.getTextWidth(text);
  doc.setFontSize(previous);
  return width;
}

// Functional gate: while a PDF is being generated the disabled button is only
// the visual side — this flag blocks the generation itself, no matter who
// calls (button click, programmatic invocation, future callers).
let generating = false;

/** True while a PDF generation is in flight. */
export function isPdfGenerating(): boolean {
  return generating;
}

/** Production entry: build + client-side download. Rejected (returns false)
 *  while another generation is still in flight. */
export async function generatePdf(config: AppConfig, inputs: PdfInputs): Promise<boolean> {
  if (generating) return false; // one generation at a time
  generating = true;
  try {
    const now = new Date(); // one stamp for the metadata title and the file name
    const { doc, qrOmitted } = await buildPdf(config, inputs, { now });
    doc.save(pdfFileName(config.zeitzone, now));
    return qrOmitted;
  } finally {
    generating = false;
  }
}
