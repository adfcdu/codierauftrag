/**
 * Barcode rendering via bwip-js (frozen options).
 * Named encoder imports only (tree-shaking); renders to an offscreen canvas.
 * QR-capacity guard: ECC M → retry once at ECC L → caller renders the page
 * without QR image and QR note.
 */

import { code128, code39, code39ext, qrcode } from '@bwip-js/browser';
import type { AppConfig } from '../configTypes.js';

/** Minimal canvas surface bwip-js needs (DOM canvas in the app, node canvas in tests). */
export interface BarcodeCanvas {
  width: number;
  height: number;
  getContext(contextId: '2d'): CanvasRenderingContext2D;
  toDataURL(type: string): string;
}

export interface BarcodeDeps {
  createCanvas?: () => BarcodeCanvas;
}

/** 1D encoder types — 'qr' is dispatched to the QR encoder instead. */
type OneDBarcodeTyp = Exclude<AppConfig['barcodeTyp'], 'qr'>;

const ENCODERS: Record<OneDBarcodeTyp, (canvas: never, opts: unknown) => void> = {
  code128: code128 as unknown as (canvas: never, opts: unknown) => void,
  code39: code39 as unknown as (canvas: never, opts: unknown) => void,
  code39ext: code39ext as unknown as (canvas: never, opts: unknown) => void,
};

function makeCanvas(deps?: BarcodeDeps): BarcodeCanvas {
  if (deps?.createCanvas) return deps.createCanvas();
  return document.createElement('canvas') as unknown as BarcodeCanvas;
}

/**
 * The frozen 1D render options — bars only, NO label: bwip-js's text engine
 * offers its built-in OCR fonts or a TTF registered via `loadFont`, but the
 * label must use jsPDF's helvetica — a base-14 PDF font with no font file —
 * so pdf.ts draws the label itself.
 */
export function build1DOptions(config: AppConfig, barcodeContent: string): Record<string, unknown> {
  return {
    text: barcodeContent,
    // Code 128 with kept umlauts: hand the Latin-1 chars to bwip-js as raw bytes
    // (binarytext) instead of its default UTF-8 encoding — BWIPP inserts FNC4
    // itself, so the scanner reads e.g. Ä as byte C4, not as UTF-8 C3 84.
    // Content chars are < U+0100 by construction (translit keep-path); binarytext
    // throws on 16-bit chars, which the EIN letter check already rejects.
    ...(config.barcodeTyp === 'code128' && config.umlauteImBarcode ? { binarytext: true } : {}),
    height: 15,
    width: 65,
    scale: 4,
    ...(config.includeBarcodeCheck ? { includecheck: true } : {}), // C39E+ check character
  };
}

/** 1D barcode: frozen render options. 'qr' is rejected — use renderEinCode. */
export function render1DBarcode(
  config: AppConfig,
  barcodeContent: string,
  deps?: BarcodeDeps,
): string {
  const typ = config.barcodeTyp;
  if (typ === 'qr') throw new Error('render1DBarcode: BARCODE_TYP=QR gehört zu renderEinCode');
  const canvas = makeCanvas(deps);
  ENCODERS[typ](canvas as never, build1DOptions(config, barcodeContent));
  return canvas.toDataURL('image/png');
}

export interface QrRenderResult {
  dataUrl: string;
  eclevel: 'M' | 'L';
}

/**
 * QR code: ECC M first; on bwip-js' capacity error one retry at ECC L; null
 * when the payload exceeds the format entirely.
 * Quiet zone = 4 modules via padding* (NOT border*).
 *//**
 * QR options — quiet zone 4 modules via padding* (NOT border*):
 * the bwip-js padding unit is scale px while a QR module is 2·scale px
 * → 8 units = 4 modules.
 */
export function buildQrOptions(text: string, eclevel: 'M' | 'L'): Record<string, unknown> {
  // eclevel is a qrcode-encoder option the bwip-js types don't declare (passes through)
  return {
    text,
    eclevel,
    paddingleft: 8,
    paddingright: 8,
    paddingtop: 8,
    paddingbottom: 8,
    scale: 4,
  };
}

export function renderQrCode(text: string, deps?: BarcodeDeps): QrRenderResult | null {
  for (const eclevel of ['M', 'L'] as const) {
    try {
      const canvas = makeCanvas(deps);
      qrcode(canvas as never, buildQrOptions(text, eclevel) as unknown as Parameters<typeof qrcode>[1]);
      return { dataUrl: canvas.toDataURL('image/png'), eclevel };
    } catch {
      // capacity error → try the next level
    }
  }
  return null;
}

/**
 * EIN code image for the PDF — dispatches on BARCODE_TYP: the 1D barcode
 * (code128/code39/code39ext) or, with 'qr', a QR code holding the same EIN
 * string. Kept umlauts need no FNC4 in the QR: bwip-js encodes the string
 * as UTF-8, which QR decoders read natively (unlike the SIC 1D scanner).
 * Null only when the QR capacity guard fell through — practically
 * unreachable for the short, fixed-length EIN.
 */
export function renderEinCode(
  config: AppConfig,
  barcodeContent: string,
  deps?: BarcodeDeps,
): string | null {
  if (config.barcodeTyp === 'qr') {
    return renderQrCode(barcodeContent, deps)?.dataUrl ?? null;
  }
  return render1DBarcode(config, barcodeContent, deps);
}
