/**
 * PDF-Text-Roundtrip (Phase 6 der Roboto-Unifizierung): buildPdf erzeugt ein
 * Dokument mit Unicode-Testwerten, pdfjs-dist extrahiert den Text wieder —
 * jeder druckbare Teststring muss unverstümmelt auftauchen (kein Notdef-
 * Kästchen, kein Dropping, kein WinAnsi-Salat). Ergänzt den Byte-Stream-
 * Check aus pdfFont.test.ts um die inhaltliche Wahrheit.
 *
 * pdfjs-dist ist devDependency (npm audit: keine neuen Befunde gegenüber
 * der Baseline). Extraktion über den Legacy-Build, ohne Worker/Render-
 * Pfad — nur getTextContent.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

import { setConfig } from '../../client/src/configTypes.js';
import type { AppConfig } from '../../client/src/configTypes.js';
import { buildPdf } from '../../client/src/pdf/pdf.js';
import type { PdfOverrides } from '../../client/src/pdf/pdf.js';
import type { FormValues, StreetcodeState } from '../../client/src/values.js';
import { parseConfig } from '../src/config/parseConfig.js';
import { buildPublicConfig } from '../src/routes/config.js';
import { createCanvasShim } from './helpers/canvasShim.js';
import { envFixture } from './helpers/fixtures.js';

const FONTS_DIR = join(import.meta.dirname, '..', '..', 'client', 'public', 'fonts');
const LOGO = join(import.meta.dirname, '..', '..', 'client', 'public', 'img', 'ADFC-logo-white.png');

function useConfig(overrides: Record<string, string | undefined> = {}): AppConfig {
  const parsed = parseConfig({ ...envFixture('minimal-valid.env'), TZ: 'Europe/Berlin', ...overrides });
  if ('errors' in parsed) throw new Error('fixture invalid: ' + JSON.stringify(parsed.errors));
  const config = buildPublicConfig(parsed.config, '1.0.0-test');
  setConfig(config);
  return config;
}

const NOW = new Date('2026-06-15T10:30:00+02:00');

/** Alle druckbaren Sonderzeichen-Fälle aus der Testmatrix (Plan 7.1). */
function inputs(): { values: FormValues; state: StreetcodeState } {
  return {
    values: {
      vorname: 'Łukasz',
      nachname: 'Şahin-Čermák',
      ort: 'Düsselburg',
      strasse: 'Musterstraße „Süd“',
      hausnr: '42',
      mitglied: true,
      bikes: [
        {
          marke: 'Δημήτρης Жуков',
          modell: 'Őrs-Āboliņš-Đoković',
          farbe: 'weiß €',
          typ: 'Trekkingrad',
          art: 'Damenrad',
          schaltung: 'Nabenschaltung',
          anzGaenge: '7',
          rahmenNummern: [{ rahmenNr: 'ẞ-Œuvre-Ÿ', nrPos: 'Sattelrohr' }],
          ebike: false,
          carbonRahmen: false,
          akku: false,
          anhaenger: false,
        },
      ],
    },
    state: {
      city: { name: 'Düsselburg', plateCode: 'DU', subCode: '00', ags: '05111000' },
      street: { name: 'Musterstraße „Süd“', code: '0042' },
      inFlight: false,
    },
  };
}

function overrides(): PdfOverrides {
  return {
    now: NOW,
    timestamp: '15.06.2026 10:30:00',
    version: '1.0.0-test',
    qrUrl: 'https://example.org/codierauftrag#v=TEST',
    logoDataUrl: 'data:image/png;base64,' + readFileSync(LOGO).toString('base64'),
    barcodeDeps: { createCanvas: () => createCanvasShim() },
    fontData: {
      regular: readFileSync(join(FONTS_DIR, 'Roboto-Regular.subset.ttf')).toString('base64'),
      bold: readFileSync(join(FONTS_DIR, 'Roboto-Bold.subset.ttf')).toString('base64'),
    },
  };
}

async function extractText(pdfBytes: Uint8Array): Promise<string> {
  const task = getDocument({
    data: pdfBytes,
    isEvalSupported: false,
    disableFontFace: true,
  });
  const doc = await task.promise;
  const parts: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    for (const item of content.items) {
      if ('str' in item) parts.push(item.str);
    }
  }
  await task.destroy();
  return parts.join('\n');
}

describe('PDF-Text-Roundtrip (pdfjs-dist)', () => {
  it('extrahiert alle Unicode-Testwerte unverstümmelt', async () => {
    const config = useConfig();
    const { doc } = await buildPdf(config, inputs(), overrides());
    const bytes = new Uint8Array(doc.output('arraybuffer'));
    const text = await extractText(bytes);

    // Latein Extended-A (vorher WinAnsi-Verstümmelung: Ł→A, Ş→?, Č→?)
    expect(text).toContain('Łukasz');
    expect(text).toContain('Şahin-Čermák');
    // Griechisch + Kyrillisch (vorher Glyphen-Salat)
    expect(text).toContain('Δημήτρης');
    expect(text).toContain('Жуков');
    // Weitere Extended-A-Fälle
    expect(text).toContain('Őrs-Āboliņš-Đoković');
    // ẞ, Œ, Ÿ, € und deutsche Anführungszeichen
    expect(text).toContain('ẞ-Œuvre-Ÿ');
    expect(text).toContain('weiß €');
    expect(text).toContain('Musterstraße „Süd“');
    // Deutsch unverändert
    expect(text).toContain('Düsselburg');
  }, 30_000);

  it('kein Ersatzz-Glyph und kein WinAnsi-Rest im extrahierten Text', async () => {
    const config = useConfig();
    const { doc } = await buildPdf(config, inputs(), overrides());
    const bytes = new Uint8Array(doc.output('arraybuffer'));
    const text = await extractText(bytes);

    // Notdef-/Ersatzz-Charakter und typische WinAnsi-Verstümmelungen
    // (Łukasz wurde früher zu „Aukasz“ verstümmelt) dürfen nicht auftauchen.
    expect(text).not.toContain('\uFFFD');
    expect(text).not.toContain('Aukasz');
    expect(text).not.toContain('(cid:');
  }, 30_000);
});
