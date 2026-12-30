/**
 * PDF-Schrifteinbettung (Phase 2 der Roboto-Unifizierung): buildPdf bettet die
 * Roboto-Subset-TTFs ein statt Base-14-Helvetica. Geprüft am erzeugten
 * PDF-Byte-Stream (latin1) — ohne pdftotext/pdfjs in CI:
 * - kein /BaseFont /Helvetica mehr, stattdessen Roboto-Font-Dicts,
 * - putOnlyUsedFonts hält das PDF klein (sonst lägen ~176 kB TTFs drin),
 * - ohne Schriftdaten schlägt die Erzeugung mit FontLoadError fehl
 *   (deutsche Meldung, wird in form/resolve.ts am Button angezeigt).
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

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

function inputs(): { values: FormValues; state: StreetcodeState } {
  return {
    values: {
      vorname: 'Łukasz',
      nachname: 'Öztürk',
      ort: 'Düsselburg',
      strasse: 'Musterstraße',
      hausnr: '42',
      mitglied: true,
      bikes: [
        {
          marke: 'Radmarke',
          modell: 'City',
          farbe: 'blau',
          typ: 'Trekkingrad',
          art: 'Damenrad',
          schaltung: 'Nabenschaltung',
          anzGaenge: '7',
          rahmenNummern: [{ rahmenNr: 'ABC123', nrPos: 'Sattelrohr' }],
          ebike: false,
          carbonRahmen: false,
          akku: false,
          anhaenger: false,
        },
      ],
    },
    state: {
      city: { name: 'Düsselburg', plateCode: 'DU', subCode: '00', ags: '05111000' },
      street: { name: 'Musterstraße', code: '0042' },
      inFlight: false,
    },
  };
}

function overrides(fontData?: { regular: string; bold: string }): PdfOverrides {
  return {
    now: NOW,
    timestamp: '15.06.2026 10:30:00',
    version: '1.0.0-test',
    qrUrl: 'https://example.org/codierauftrag#v=TEST',
    logoDataUrl: 'data:image/png;base64,' + readFileSync(LOGO).toString('base64'),
    barcodeDeps: { createCanvas: () => createCanvasShim() },
    fontData,
  };
}

function fontDataFromDisk(): { regular: string; bold: string } {
  return {
    regular: readFileSync(join(FONTS_DIR, 'Roboto-Regular.subset.ttf')).toString('base64'),
    bold: readFileSync(join(FONTS_DIR, 'Roboto-Bold.subset.ttf')).toString('base64'),
  };
}

describe('PDF-Schrifteinbettung (client/src/pdf/font.ts)', () => {
  it('bettet Roboto ein und verwendet kein Base-14-Helvetica mehr', async () => {
    const config = useConfig();
    const { doc } = await buildPdf(config, inputs(), overrides(fontDataFromDisk()));
    const out = Buffer.from(doc.output('arraybuffer')).toString('latin1');
    expect(out.startsWith('%PDF-')).toBe(true);
    expect(out).not.toContain('/BaseFont /Helvetica');
    expect(out).not.toContain('/BaseFont /Arial');
    // jsPDF-Subset-Tag (Buchstaben + '+') vor dem Fontnamen aus der name-Tabelle
    expect(out).toMatch(/\/BaseFont \/[A-Za-z0-9+]*Roboto/);
  });

  it('putOnlyUsedFonts hält das PDF klein (keine Volleinbettung der ~88-kB-TTFs)', async () => {
    const config = useConfig();
    const { doc } = await buildPdf(config, inputs(), overrides(fontDataFromDisk()));
    const out = Buffer.from(doc.output('arraybuffer'));
    // Volleinbettung beider TTFs allein wären >176 kB; mit Subsetting bleibt
    // das Dokument inklusive Logo + Barcode-Bilder deutlich darunter.
    expect(out.length).toBeLessThan(150_000);
  });

  it('schlägt ohne Schriftdaten mit FontLoadError und deutscher Meldung fehl', async () => {
    const config = useConfig();
    // Ohne fontData-Override versucht font.ts einen HTTP-Fetch der TTFs, der
    // in node an der root-relativen URL scheitert → FontLoadError.
    const err: unknown = await buildPdf(config, inputs(), overrides(undefined)).then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toMatchObject({ name: 'FontLoadError' });
    expect((err as Error).message).toMatch(/Schriftdateien/);
  });
});
