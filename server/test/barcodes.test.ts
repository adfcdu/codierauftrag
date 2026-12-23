/**
 * 1D-Barcode-Optionen (client/src/pdf/barcodes.ts) — binarytext bei Code 128.
 *
 * Der SIC-Scanner erwartet Latin-1-Bytes; bwip-js kodiert `text` ohne
 * binarytext als UTF-8 (Ä → C3 84 statt Latin-1 C4). Mit binarytext: true
 * reicht bwip-js die Zeichen-Codes roh als Bytes durch und BWIPP setzt FNC4
 * automatisch ("encoded automatically"). Geprüft wird die Optionskombination
 * aus build1DOptions() (nur Code 128 + UMLAUTE_IM_BARCODE) sowie über
 * bwip-js' raw()-Stack, dass die Option im Encoder wirklich ankommt:
 * Umlaut-Text ändert das Balkenmuster, ASCII-Text nicht. Die Hardware-Gegenprobe
 * (SIC-Scanner mit ÄÖÜäöü und separat ß, Positivkontrolle: Beispielbarcodes
 * der SIC-Anleitung) bleibt ein manueller Schritt vor der produktiven Übernahme.
 */

import { describe, expect, it } from 'vitest';

import bwipjs from '@bwip-js/browser';

import { barcodeKeepsUmlauts, setConfig } from '../../client/src/configTypes.js';
import type { AppConfig } from '../../client/src/configTypes.js';
import { build1DOptions } from '../../client/src/pdf/barcodes.js';
import { parseConfig } from '../src/config/parseConfig.js';
import { buildPublicConfig } from '../src/routes/config.js';
import { envFixture } from './helpers/fixtures.js';

function useConfig(overrides: Record<string, string | undefined> = {}): AppConfig {
  const parsed = parseConfig({ ...envFixture('minimal-valid.env'), TZ: 'Europe/Berlin', ...overrides });
  if ('errors' in parsed) throw new Error('fixture invalid: ' + JSON.stringify(parsed.errors));
  const config = buildPublicConfig(parsed.config, '1.0.0-test');
  setConfig(config);
  return config;
}

/** Balkenmuster (sbs) des echten bwip-js-Encoders für die Optionen aus build1DOptions(). */
function rawSbs(config: AppConfig, content: string): number[] {
  const options = build1DOptions(config, content) as { text: string };
  const stack = bwipjs.raw({ bcid: 'code128', ...options }) as unknown as Array<{ sbs: number[] }>;
  return stack[0].sbs;
}

const modules = (sbs: number[]): number => sbs.reduce((sum, w) => sum + w, 0);

describe('build1DOptions — binarytext nur bei Code 128 mit UMLAUTE_IM_BARCODE', () => {
  it('code128 + Umlaute (Defaults): binarytext true, Text identisch, übrige Optionen unverändert', () => {
    const config = useConfig(); // minimal-valid: BARCODE_TYP=CODE128, UMLAUTE_IM_BARCODE=true (Defaults)
    const content = 'DU0002135091ßÖ26';
    const opts = build1DOptions(config, content);
    expect(opts.binarytext).toBe(true);
    expect(opts.text).toBe(content);
    expect(opts).toMatchObject({ height: 15, width: 65, scale: 4 });
    expect(opts).not.toHaveProperty('includecheck');
  });

  it('code128 ohne Umlaute (UMLAUTE_IM_BARCODE=false): kein binarytext', () => {
    const config = useConfig({ UMLAUTE_IM_BARCODE: 'false' });
    const opts = build1DOptions(config, 'DU0002135091SO26');
    expect(opts).not.toHaveProperty('binarytext');
    expect(opts.text).toBe('DU0002135091SO26');
  });

  it('code39/code39ext: nie binarytext — auch nicht mit UMLAUTE_IM_BARCODE=true', () => {
    for (const typ of ['CODE39', 'CODE39EXT']) {
      const config = useConfig({ BARCODE_TYP: typ, UMLAUTE_IM_BARCODE: 'true' });
      expect(build1DOptions(config, 'DU0002135091SO26')).not.toHaveProperty('binarytext');
    }
  });

  it('C39E+ behält includecheck, bekommt aber kein binarytext', () => {
    const config = useConfig({ BARCODE_TYP: 'C39E+' });
    const opts = build1DOptions(config, 'DU0002135091SO26');
    expect(opts.includecheck).toBe(true);
    expect(opts).not.toHaveProperty('binarytext');
  });

  it('binarytext-Bedingung deckt sich mit barcodeKeepsUmlauts() — Content- und Encoding-Schalter bleiben synchron', () => {
    for (const overrides of [
      {},
      { UMLAUTE_IM_BARCODE: 'false' },
      { BARCODE_TYP: 'CODE39' },
      { BARCODE_TYP: 'CODE39EXT', UMLAUTE_IM_BARCODE: 'true' },
      { BARCODE_TYP: 'C39E+' },
    ]) {
      const config = useConfig(overrides);
      const opts = build1DOptions(config, 'DU0002135091ßÖ26');
      expect('binarytext' in opts, JSON.stringify(overrides)).toBe(barcodeKeepsUmlauts());
    }
  });
});

describe('binarytext im echten Encoder (bwip-js raw) — die Option kommt an', () => {
  it('Umlaut-Text: Balkenmuster mit binarytext anders als ohne (UTF-8)', () => {
    const content = 'DU0002135091ßÖ26';
    const withBinary = rawSbs(useConfig(), content);
    const without = rawSbs(useConfig({ UMLAUTE_IM_BARCODE: 'false' }), content);
    expect(withBinary).not.toEqual(without);
  });

  it('Umlaut-Text: binarytext kodiert kompakter (Latin-1-Byte + FNC4 statt UTF-8-Doppelbytes)', () => {
    const content = 'ÄÖÜäöüß';
    const withBinary = rawSbs(useConfig(), content);
    const without = rawSbs(useConfig({ UMLAUTE_IM_BARCODE: 'false' }), content);
    expect(modules(withBinary)).toBeLessThan(modules(without));
  });

  it('ASCII-Text: binarytext ändert das Balkenmuster nicht', () => {
    const content = 'DU0002135091JG26';
    expect(rawSbs(useConfig(), content)).toEqual(rawSbs(useConfig({ UMLAUTE_IM_BARCODE: 'false' }), content));
  });

  it('binarytext akzeptiert nur Latin-1 (< U+0100) — 16-Bit-Zeichen werfen (EIN-Lettercheck schließt sie aus)', () => {
    expect(() => rawSbs(useConfig(), 'A€B')).toThrow(/16-bit chars/);
  });
});
