/**
 * 1D-Barcode-Optionen (client/src/pdf/barcodes.ts) — binarytext bei Code 128.
 *
 * Der SIC-Scanner erwartet Latin-1-Bytes; bwip-js kodiert `text` ohne
 * binarytext als UTF-8 (Ä → C3 84 statt Latin-1 C4). Mit binarytext: true
 * reicht bwip-js die Zeichen-Codes roh als Bytes durch und BWIPP setzt FNC4
 * automatisch ("encoded automatically"). Geprüft wird die Optionskombination
 * aus build1DOptions() (nur Code 128 + UMLAUTE_IM_BARCODE) sowie über
 * bwip-js' raw()-Stack, dass die Option im Encoder wirklich ankommt:
 * Umlaut-Text ändert das Balkenmuster, ASCII-Text nicht. Auf Codeword-Ebene
 * rekonstruiert decodeC128() daraus die Scanner-Bytefolge und prüft das
 * SIC-Prinzip (Anleitung S. 4: FNC4 + Latin-1-Wert − 128, Ä = \xD5\x44 mit
 * \xD5 = FNC4): mit binarytext kommen exakt die Latin-1-Bytes des Inhalts
 * heraus, ohne binarytext die UTF-8-Bytes. Die Hardware-Gegenprobe
 * (SIC-Scanner mit ÄÖÜäöü und separat ß, Positivkontrolle: Beispielbarcodes
 * der SIC-Anleitung) bleibt ein manueller Schritt vor der produktiven Übernahme.
 */

import { describe, expect, it } from 'vitest';

import bwipjs from '@bwip-js/browser';

import { barcodeKeepsUmlauts, setConfig } from '../../client/src/configTypes.js';
import type { AppConfig } from '../../client/src/configTypes.js';
import { build1DOptions, render1DBarcode, renderEinCode } from '../../client/src/pdf/barcodes.js';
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

/**
 * ISO-15417-Code-128-Patterns (Breitenfolge bar/space je Codeword), indiziert
 * nach Codeword-Wert 0..106 — deckungsgleich mit BWIPPs /encs-Tabelle in
 * barcode.ps; Wert 106 = Stop (7 Elemente, alle anderen 6).
 */
const C128_PATTERNS = (
  '212222 222122 222221 121223 121322 131222 122213 ' +
  '122312 132212 221213 221312 231212 112232 122132 ' +
  '122231 113222 123122 123221 223211 221132 221231 ' +
  '213212 223112 312131 311222 321122 321221 312212 ' +
  '322112 322211 212123 212321 232121 111323 131123 ' +
  '131321 112313 132113 132311 211313 231113 231311 ' +
  '112133 112331 132131 113123 113321 133121 313121 ' +
  '211331 231131 213113 213311 213131 311123 311321 ' +
  '331121 312113 312311 332111 314111 221411 431111 ' +
  '111224 111422 121124 121421 141122 141221 112214 ' +
  '112412 122114 122411 142112 142211 241211 221114 ' +
  '413111 241112 134111 111242 121142 121241 114212 ' +
  '124112 124211 411212 421112 421211 212141 214121 ' +
  '412121 111143 111341 131141 114113 114311 411113 ' +
  '411311 113141 114131 311141 411131 211412 211214 ' +
  '211232 2331112'
).split(' ');

/**
 * Dekodiert eine sbs-Breitenfolge zu der Bytefolge, die ein Code-128-Scanner
 * rekonstruiert (Scanner-Sicht, ISO 15417): Sets A/B/C mit CODE-Latches, SHIFT
 * und FNC4 — einzelnes FNC4 shiftet nur das nächste Zeichen in die andere
 * Hälfte, doppeltes FNC4 latcht. FNC4 ist set-abhängig: Wert 100 in Set B,
 * Wert 101 in Set A (BWIPP charmaps); in Set C sind 100/101 die CODE-Latches.
 * Die Checksumme wird dabei verifiziert.
 */
function decodeC128(sbs: number[]): number[] {
  const body = sbs.join('').slice(0, -7); // Stop-Pattern (7 Elemente) abtrennen
  const cws: number[] = [];
  for (let i = 0; i < body.length; i += 6) {
    const value = C128_PATTERNS.indexOf(body.slice(i, i + 6));
    if (value < 0) throw new Error(`unbekanntes Code-128-Pattern ${body.slice(i, i + 6)}`);
    cws.push(value);
  }
  const check = cws.pop();
  if (check === undefined || cws[0] < 103 || cws[0] > 105) throw new Error('kein gültiger Code-128-Start');
  let sum = cws[0];
  for (let i = 1; i < cws.length; i++) sum += i * cws[i];
  if (sum % 103 !== check) throw new Error('Code-128-Checksumme ungültig');

  const bytes: number[] = [];
  let set = cws[0] - 103; // Start A/B/C → 0/1/2
  let upper = false; // FNC4-Latch-Zustand (obere 128 Zeichen)
  let fnc4Run = 0;
  let shiftSet = -1; // SHIFT (Wert 98): nächstes Zeichen im anderen A/B-Set
  for (const v of cws.slice(1)) {
    const active = shiftSet >= 0 ? shiftSet : set;
    if (active === 2) {
      // Set C: 0..99 = Datenpaare, 100/101 = CODE B/A
      if (v <= 99) {
        bytes.push(48 + Math.floor(v / 10), 48 + (v % 10));
        fnc4Run = 0;
        continue;
      }
      if (v === 100 || v === 101) {
        set = v === 100 ? 1 : 0;
        shiftSet = -1;
        fnc4Run = 0;
        continue;
      }
      throw new Error(`unerwartetes Codeword ${v} in Set C`);
    }
    if (v === 98) { // SHIFT (nur in A/B): nächstes Zeichen im anderen Set
      shiftSet = active === 0 ? 1 : 0;
      continue;
    }
    if (v === 99) { // CODE C
      set = 2;
      shiftSet = -1;
      fnc4Run = 0;
      continue;
    }
    if (v === 100 || v === 101) {
      const isFnc4 = (active === 0 && v === 101) || (active === 1 && v === 100);
      if (isFnc4) {
        fnc4Run++;
        continue;
      }
      set = v === 100 ? 1 : 0; // CODE B (Set A) / CODE A (Set B)
      shiftSet = -1;
      fnc4Run = 0;
      continue;
    }
    if (v >= 96) throw new Error(`unerwartetes Sondercodeword ${v}`);
    let byte = active === 0 ? (v < 64 ? v + 32 : v - 64) : v + 32;
    let effectiveUpper = upper;
    if (fnc4Run === 1) effectiveUpper = !upper; // ein-shot Shift in die andere Hälfte
    else if (fnc4Run >= 2) { upper = !upper; effectiveUpper = upper; } // Doppel-FNC4 = Latch
    if (effectiveUpper) byte += 128;
    bytes.push(byte);
    fnc4Run = 0;
    shiftSet = -1;
  }
  return bytes;
}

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

describe('Codeword-Ebene — dekodierte Scanner-Bytes (SIC-Prinzip: FNC4 + Latin-1-Wert − 128)', () => {
  it('mit binarytext dekodiert der Barcode exakt die Latin-1-Bytes des Inhalts', () => {
    const config = useConfig(); // code128 + UMLAUTE_IM_BARCODE=true → binarytext
    // Enthält die Beispiele der SIC-Anleitung E1 v2.2.3.4 S. 4 ('üABC', Einzel-
    // umlaute, Umlaut-Lauf 'ÄÖÜäöü', 'Ä1Ö2Ü3ä4ö5ü6'): unser Generator reproduziert
    // deren Wert-Zeichen-Labels (D, V, \, d, v, |, |ABC, DV\dv|, D1V2\3d4v5|6) und
    // liefert dekodiert exakt die Latin-1-Bytes. Ä → [C4] ist genau der
    // Anleitungsfall (\xD5\x44 = FNC4 + 44hex); ß separat; dazu die EIN-Form mit
    // Set-C-Ziffernblöcken und einzelnen FNC4-Shifts je Umlaut.
    for (const content of ['Ä', 'Ö', 'Ü', 'ä', 'ö', 'ü', 'ß', 'AÄB', 'üABC', 'ÄÖÜäöü', 'ÄÖÜäöüß', 'Ä1Ö2Ü3ä4ö5ü6', 'DU0002135091ßÖ26', 'DU0002135091JG26']) {
      // Latin-1-Byte = Codepoint (alle Zeichen hier < U+0100)
      const expected = [...content].map((ch) => ch.codePointAt(0) ?? 0);
      expect(decodeC128(rawSbs(config, content)), content).toEqual(expected);
    }
  });

  it('ohne binarytext dekodiert der Barcode die UTF-8-Bytes — Dokumentation des ursprünglichen Fehlers (Positivkontrolle des Decoders)', () => {
    const config = useConfig({ UMLAUTE_IM_BARCODE: 'false' });
    for (const content of ['Ä', 'ß', 'ÄÖÜäöüß', 'DU0002135091ßÖ26']) {
      const expected = [...new TextEncoder().encode(content)];
      expect(decodeC128(rawSbs(config, content)), content).toEqual(expected);
    }
    expect(decodeC128(rawSbs(config, 'Ä'))).toEqual([0xc3, 0x84]); // nicht Latin-1 [0xc4]
  });
});

describe('renderEinCode — Dispatch auf BARCODE_TYP (echter bwip-js-Encoder, Fake-Canvas)', () => {
  /** Fake-Canvas: Der Klassenname muss HTMLCanvasElement sein (bwip-js-IsCanvas-
   *  Check); die Bitmap-Dimensionen werden aufgezeichnet, toDataURL liefert einen
   *  Marker statt eines echten PNG. */
  class HTMLCanvasElement {
    width = 0;
    height = 0;
    dims: { w: number; h: number } | null = null;

    getContext() {
      return {
        fillStyle: '',
        setTransform() {},
        clearRect() {},
        fillRect() {},
        getImageData: (_x: number, _y: number, w: number, h: number) => {
          this.width = w;
          this.height = h;
          this.dims = { w, h };
          return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
        },
        putImageData() {},
      };
    }

    toDataURL() {
      return 'data:image/png;base64,fake';
    }
  }

  it('QR-Typ: quadratischer QR mit der EIN; 1D-Typen: breite Balken', () => {
    const content = 'DU0002135091SO26';

    const qrCanvas = new HTMLCanvasElement();
    const qrUrl = renderEinCode(useConfig({ BARCODE_TYP: 'QR' }), content, {
      createCanvas: () => qrCanvas as never,
    });
    expect(qrUrl).toBe('data:image/png;base64,fake');
    expect(qrCanvas.dims).not.toBeNull();
    expect(qrCanvas.dims!.w).toBe(qrCanvas.dims!.h); // QR ist quadratisch

    const barCanvas = new HTMLCanvasElement();
    const barUrl = renderEinCode(useConfig(), content, {
      createCanvas: () => barCanvas as never,
    });
    expect(barUrl).toBe('data:image/png;base64,fake');
    expect(barCanvas.dims!.w).toBeGreaterThan(barCanvas.dims!.h); // 1D-Balken sind breit
  });

  it('QR mit behaltenen Umlauten rendert (native UTF-8, kein binarytext nötig)', () => {
    const canvas = new HTMLCanvasElement();
    const url = renderEinCode(useConfig({ BARCODE_TYP: 'QR' }), 'DU0002135091ßÖ26', {
      createCanvas: () => canvas as never,
    });
    expect(url).toBe('data:image/png;base64,fake');
    expect(canvas.dims!.w).toBe(canvas.dims!.h);
  });

  it('render1DBarcode weist den QR-Typ zurück (Dispatch gehört zu renderEinCode)', () => {
    expect(() => render1DBarcode(useConfig({ BARCODE_TYP: 'QR' }), 'DU0002135091SO26')).toThrow(
      /renderEinCode/,
    );
  });
});
