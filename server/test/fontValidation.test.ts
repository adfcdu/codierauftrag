/**
 * Phase 5: Zeichen-Coverage-Validierung und Prefill-Bereinigung
 * (client/src/values.ts). Geprüft werden die reinen Funktionen rund um
 * generated/fontCoverage.ts (Single Source of Truth der druckbaren
 * Codepoints): unprintableMessage, validateField-Coverage, anyUnprintable
 * (genPdf-Gate) und sanitizePrefill (QR-Reload: NFC + stilles Verwerfen).
 */

import { describe, expect, it } from 'vitest';

import { setConfig } from '../../client/src/configTypes.js';
import {
  anyUnprintable,
  emptyBike,
  isCodeGenerateable,
  maskTrailerIrrelevantFields,
  sanitizePrefill,
  unprintableMessage,
  validateField,
} from '../../client/src/values.js';
import type { FormValues, StreetcodeState } from '../../client/src/values.js';
import { parseConfig } from '../src/config/parseConfig.js';
import { buildPublicConfig } from '../src/routes/config.js';
import { envFixture } from './helpers/fixtures.js';

// CONFIG über den echten Konfigurationsweg (wie ein.test.ts): validateField
// ruft initialProblem → isDeviceChar → barcodeKeepsUmlauts (CONFIG).
const parsed = parseConfig({ ...envFixture('minimal-valid.env'), TZ: 'Europe/Berlin' });
if ('errors' in parsed) throw new Error('fixture invalid: ' + JSON.stringify(parsed.errors));
setConfig(buildPublicConfig(parsed.config, '1.0.0-test'));

function formValues(overrides: Partial<FormValues> = {}): FormValues {
  return {
    vorname: 'Anna',
    nachname: 'Müller',
    ort: 'Duisburg',
    strasse: 'Musterstraße',
    hausnr: '42',
    mitglied: false,
    bikes: [emptyBike()],
    ...overrides,
  };
}

const state: StreetcodeState = { inFlight: false };

/** Resolved streetcode state — makes isEinValid pass for clean values. */
const resolvedState: StreetcodeState = {
  city: { name: 'Duisburg', plateCode: 'DU', subCode: '00', ags: '05112000' },
  street: { name: 'Musterstraße', code: '0042' },
  inFlight: false,
};

describe('unprintableMessage', () => {
  it('returns false for printable text (Latin, umlauts, Greek, Cyrillic)', () => {
    expect(unprintableMessage('Vorname', 'Łukasz Şahin Δημήτρης Жуков ẞ € „Test“')).toBe(false);
  });

  it('names the first unprintable codepoint (CJK)', () => {
    expect(unprintableMessage('Vorname', 'Ann山')).toBe(
      'Das Feld „Vorname“ enthält ein nicht druckbares Zeichen: „山“',
    );
  });

  it('catches emoji', () => {
    expect(unprintableMessage('Nachname', 'Müller🚲')).toBe(
      'Das Feld „Nachname“ enthält ein nicht druckbares Zeichen: „🚲“',
    );
  });

  it('catches polytonic Greek (U+1F00 block missing from Roboto)', () => {
    expect(unprintableMessage('Ort', 'Ἀθήνα')).toBe(
      'Das Feld „Ort“ enthält ein nicht druckbares Zeichen: „Ἀ“',
    );
  });

  it('catches Cyrillic U+052F (in block range but missing from the cmap)', () => {
    expect(unprintableMessage('Ort', 'A\u052F')).toBe(
      'Das Feld „Ort“ enthält ein nicht druckbares Zeichen: „\u052F“',
    );
  });
});

describe('validateField coverage', () => {
  it('blank-form rule still suppresses all messages', () => {
    const blank = formValues({
      vorname: '',
      nachname: '',
      ort: '',
      strasse: '',
      hausnr: '',
    });
    expect(validateField('vorname', blank, state)).toBe(false);
    expect(validateField('ort', blank, state)).toBe(false);
  });

  it('vorname with CJK behind a valid initial → coverage message', () => {
    const values = formValues({ vorname: 'A山nne' });
    expect(validateField('vorname', values, state)).toBe(
      'Das Feld „Vorname“ enthält ein nicht druckbares Zeichen: „山“',
    );
  });

  it('vorname starting with CJK → device-initial message wins (more specific)', () => {
    const values = formValues({ vorname: '山nne' });
    const msg = validateField('vorname', values, state);
    expect(msg).toContain('erste Buchstabe');
  });

  it('ort with emoji → coverage message before resolution state', () => {
    const values = formValues({ ort: 'Duisburg🚲' });
    expect(validateField('ort', values, state)).toBe(
      'Das Feld „Ort“ enthält ein nicht druckbares Zeichen: „🚲“',
    );
  });

  it('hausnr with CJK after digits → coverage message', () => {
    const values = formValues({ hausnr: '12山' });
    expect(validateField('hausnr', values, state)).toBe(
      'Das Feld „Hausnummer“ enthält ein nicht druckbares Zeichen: „山“',
    );
  });

  it('printable special letters pass (Ł, Ş, Greek behind the initial)', () => {
    const values = formValues({ vorname: 'Łukasz', nachname: 'Şahin' });
    expect(validateField('vorname', values, state)).toBe(false);
    expect(validateField('nachname', values, state)).toBe(false);
  });
});

describe('anyUnprintable (genPdf gate)', () => {
  it('false for a clean snapshot', () => {
    expect(anyUnprintable(formValues())).toBe(false);
  });

  it('true when a bike field contains CJK', () => {
    const bike = { ...emptyBike(), marke: 'Rad山' };
    expect(anyUnprintable(formValues({ bikes: [bike] }))).toBe(true);
  });

  it('true when a frame number contains an emoji', () => {
    const bike = {
      ...emptyBike(),
      rahmenNummern: [{ rahmenNr: 'R-1🚲', nrPos: 'Sattelrohr' }],
    };
    expect(anyUnprintable(formValues({ bikes: [bike] }))).toBe(true);
  });

  it('ignores trailer-masked fields (readForm mask applies before)', () => {
    const trailer = maskTrailerIrrelevantFields({
      ...emptyBike(),
      anhaenger: true,
      typ: '山',
      marke: 'Sauber',
    });
    expect(trailer.typ).toBe('');
    expect(anyUnprintable(formValues({ bikes: [trailer] }))).toBe(false);
  });
});

describe('sanitizePrefill (QR-Reload)', () => {
  it('normalizes NFC (A + U+0308 → Ä)', () => {
    const out = sanitizePrefill({ vorname: 'A\u0308nne' });
    expect(out.vorname).toBe('Änne');
  });

  it('silently discards values with unprintable codepoints (field stays empty)', () => {
    const out = sanitizePrefill({ vorname: 'Ann山', nachname: 'Müller🚲', ort: 'Duisburg' });
    expect(out.vorname).toBe('');
    expect(out.nachname).toBe('');
    expect(out.ort).toBe('Duisburg');
  });

  it('keeps printable special characters (Ł, Ş, Greek, Cyrillic)', () => {
    const out = sanitizePrefill({ vorname: 'Łukasz', nachname: 'Şahin Δημήτρης Жуков' });
    expect(out.vorname).toBe('Łukasz');
    expect(out.nachname).toBe('Şahin Δημήτρης Жуков');
  });

  it('sanitizes bike fields and frame numbers, keeps toggles', () => {
    const bike = {
      ...emptyBike(),
      marke: 'Rad山',
      modell: 'City',
      ebike: true,
      rahmenNummern: [
        { rahmenNr: 'R-1🚲', nrPos: 'Sattelrohr' },
        { rahmenNr: 'R-2', nrPos: 'Tretlager' },
      ],
    };
    const out = sanitizePrefill({ bikes: [bike], mitglied: true });
    expect(out.mitglied).toBe(true);
    expect(out.bikes?.[0]?.marke).toBe('');
    expect(out.bikes?.[0]?.modell).toBe('City');
    expect(out.bikes?.[0]?.ebike).toBe(true);
    expect(out.bikes?.[0]?.rahmenNummern?.[0]).toEqual({ rahmenNr: '', nrPos: 'Sattelrohr' });
    expect(out.bikes?.[0]?.rahmenNummern?.[1]).toEqual({ rahmenNr: 'R-2', nrPos: 'Tretlager' });
  });

  it('normalizes NFC inside bike fields too', () => {
    const bike = { ...emptyBike(), marke: 'A\u0308BC' };
    const out = sanitizePrefill({ bikes: [bike] });
    expect(out.bikes?.[0]?.marke).toBe('ÄBC');
  });
});

describe('isCodeGenerateable (kein Code und kein Auftrag bei ungültigen Buchstaben)', () => {
  it('true for clean values with resolved codes', () => {
    expect(isCodeGenerateable(formValues(), resolvedState)).toBe(true);
  });

  it('false when a bike field contains an unprintable char — EIN parts are fine, code still suppressed', () => {
    const bike = { ...emptyBike(), marke: 'Rad山' };
    expect(isCodeGenerateable(formValues({ bikes: [bike] }), resolvedState)).toBe(false);
  });

  it('false when an unprintable char sits behind a valid initial', () => {
    expect(isCodeGenerateable(formValues({ vorname: 'A山nne' }), resolvedState)).toBe(false);
  });

  it('false for non-transliteratable initials (Greek/Cyrillic/CJK)', () => {
    expect(isCodeGenerateable(formValues({ vorname: 'Δημήτρης' }), resolvedState)).toBe(false);
    expect(isCodeGenerateable(formValues({ nachname: 'Жуков' }), resolvedState)).toBe(false);
    expect(isCodeGenerateable(formValues({ vorname: '山nne' }), resolvedState)).toBe(false);
  });

  it('ignores trailer-masked fields (snapshot is masked before)', () => {
    const trailer = maskTrailerIrrelevantFields({
      ...emptyBike(),
      anhaenger: true,
      typ: '山',
    });
    expect(isCodeGenerateable(formValues({ bikes: [trailer] }), resolvedState)).toBe(true);
  });
});
