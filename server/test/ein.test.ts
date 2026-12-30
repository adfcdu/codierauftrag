/**
 * EIN assembly + barcode text (client/src/ein.ts, client/src/translit.map.ts).
 * CONFIG kommt über den echten Konfigurationsweg (parseConfig →
 * buildPublicConfig), damit die Tests auch den UMLAUTE_IM_BARCODE-/BARCODE_TYP-Hop
 * zum Client abdecken.
 */

import { describe, expect, it } from 'vitest';

import { setConfig } from '../../client/src/configTypes.js';
import type { AppConfig } from '../../client/src/configTypes.js';
import {
  barCodeTextAndLabel,
  codeCharsConform,
  einBoxNoteText,
  einDisplayParts,
  einDisplayText,
  einParts,
  einText,
  initialProblem,
  initialsPassLetterCheck,
  isEinValid,
  translit,
} from '../../client/src/ein.js';
import { TRANSLIT } from '../../client/src/translit.map.js';
import { emptyBike, validateField } from '../../client/src/values.js';
import type { FormValues, StreetcodeState } from '../../client/src/values.js';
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

const state: StreetcodeState = {
  inFlight: false,
  city: { name: 'Düsselburg', plateCode: 'DU', subCode: '00', ags: '05111000' },
  street: { name: 'Bergische Straße', code: '02135' },
};

function values(overrides: Partial<FormValues> = {}): FormValues {
  return {
    vorname: '',
    nachname: '',
    ort: '',
    strasse: '',
    hausnr: '91',
    mitglied: false,
    bikes: [emptyBike()],
    ...overrides,
  };
}

// 2026-01-15 in Europe/Berlin → Jahr '26'
const NOW = new Date('2026-01-15T12:00:00+01:00');

describe('translit — length-preserving accent map', () => {
  it('maps every entry to at most one char (barcode never grows)', () => {
    for (const [ch, mapped] of Object.entries(TRANSLIT)) {
      expect([...mapped].length, `TRANSLIT['${ch}']`).toBeLessThanOrEqual(1);
    }
  });

  it('folds ß→s, Ä→A, Ü→U length-preserving', () => {
    expect(translit('ßÄö')).toBe('sAo');
    expect(translit('Łukasz')).toBe('Lukasz');
  });
});

describe('einParts — fixed 16-char EIN, initials always 2 chars', () => {
  it('DU 00 02135 091 + initials + year = 16 chars', () => {
    useConfig();
    const p = einParts(values({ vorname: 'Jörg', nachname: 'Gross' }), state, NOW);
    expect(p.ini).toBe('JG');
    expect(einText(values({ vorname: 'Jörg', nachname: 'Gross' }), state, NOW)).toBe('DU0002135091JG26');
  });

  it('ß initial stays a single ß (no SS expansion) — „ßas Ökar“ → ßÖ, still 16 chars', () => {
    useConfig();
    const v = values({ vorname: 'ßas', nachname: 'Ökar' });
    expect(einParts(v, state, NOW).ini).toBe('ßÖ');
    const ein = einText(v, state, NOW);
    expect(ein).toBe('DU0002135091ßÖ26');
    expect([...ein].length).toBe(16);
    expect(initialsPassLetterCheck(v)).toBe(true);
  });

  it('uppercases initials per char but never expands them', () => {
    useConfig();
    expect(einParts(values({ vorname: 'ægir', nachname: 'þor' }), state, NOW).ini).toBe('ÆÞ');
  });
});

describe('barCodeTextAndLabel — umlauts per effective switch', () => {
  const v = () => values({ vorname: 'ßas', nachname: 'Ökar' });

  it('code128 + UMLAUTE_IM_BARCODE=true (default): ßÖ kept, FNC4 — 16 chars, no warning diff', () => {
    useConfig(); // minimal-valid: BARCODE_TYP=CODE128 default, UMLAUTE_IM_BARCODE=true default
    const [content, label] = barCodeTextAndLabel(v(), state, NOW);
    expect(content).toBe('DU0002135091ßÖ26');
    expect(label).toBe(content);
    expect([...content].length).toBe(16);
    expect(einDisplayText(v(), state, NOW)).toBe(content); // Anzeige == Barcode → keine Warnzeile
    expect(einDisplayParts(v(), state, NOW).ini).toBe('ßÖ'); // roh bei behaltenen Umlauten
    expect(einBoxNoteText()).toBeNull(); // kein Hinweis bei behaltenen Umlauten
  });

  it('QR + UMLAUTE_IM_BARCODE=true: ßÖ kept (native UTF-8 im QR, kein FNC4) — Anzeige == Code', () => {
    useConfig({ BARCODE_TYP: 'QR' });
    const [content, label] = barCodeTextAndLabel(v(), state, NOW);
    expect(content).toBe('DU0002135091ßÖ26');
    expect(label).toBe(content);
    expect(einDisplayText(v(), state, NOW)).toBe(content); // Anzeige == Code → keine Warnzeile
    expect(einDisplayParts(v(), state, NOW).ini).toBe('ßÖ');
    expect(einBoxNoteText()).toBeNull();
  });

  it('QR + UMLAUTE_IM_BARCODE=false: transliteriert wie bei den 1D-Typen', () => {
    useConfig({ BARCODE_TYP: 'QR', UMLAUTE_IM_BARCODE: 'false' });
    const [content] = barCodeTextAndLabel(v(), state, NOW);
    expect(content).toBe('DU0002135091SO26');
    expect(einDisplayText(v(), state, NOW)).toBe(content);
    expect(einBoxNoteText()).toBe('Umlaute/Akzente werden nicht verwendet.');
  });

  it('UMLAUTE_IM_BARCODE=false: Anzeige transliteriert wie der Barcode (ßÖ → SO) — keine Warnzeile, Hinweis unter dem EIN-Kasten', () => {
    useConfig({ UMLAUTE_IM_BARCODE: 'false' });
    const [content] = barCodeTextAndLabel(v(), state, NOW);
    expect(content).toBe('DU0002135091SO26');
    expect([...content].length).toBe(16);
    // Roh-EIN behält ßÖ — deshalb existiert die Display-Funktion überhaupt:
    expect(einText(v(), state, NOW)).not.toBe(content);
    // Anzeige == Barcode-Inhalt → die manuelle Eingabe-Warnung feuert nie
    expect(einDisplayText(v(), state, NOW)).toBe(content);
    expect(einDisplayParts(v(), state, NOW).ini).toBe('SO');
    expect(einBoxNoteText()).toBe('Umlaute/Akzente werden nicht verwendet.');
  });

  it('code39/code39ext ignore UMLAUTE_IM_BARCODE=true: always transliterated (ASCII only)', () => {
    for (const typ of ['CODE39', 'CODE39EXT']) {
      useConfig({ BARCODE_TYP: typ, UMLAUTE_IM_BARCODE: 'true' });
      const [content] = barCodeTextAndLabel(v(), state, NOW);
      expect(content).toBe('DU0002135091SO26');
      expect([...content].length).toBe(16);
      expect(einDisplayText(v(), state, NOW)).toBe(content); // Anzeige == Barcode
      expect(einBoxNoteText()).not.toBeNull(); // Umlaute effektiv nicht behalten → Hinweis
    }
  });

  it('plain ASCII names are identical in every configuration', () => {
    for (const overrides of [
      {},
      { UMLAUTE_IM_BARCODE: 'false' },
      { BARCODE_TYP: 'CODE39' },
      { BARCODE_TYP: 'CODE39EXT', UMLAUTE_IM_BARCODE: 'true' },
      { BARCODE_TYP: 'QR' },
      { BARCODE_TYP: 'QR', UMLAUTE_IM_BARCODE: 'false' },
    ]) {
      useConfig(overrides);
      const v2 = values({ vorname: 'Jörg', nachname: 'Gross' });
      expect(barCodeTextAndLabel(v2, state, NOW)[0]).toBe('DU0002135091JG26');
    }
  });
});

describe('einDisplayParts/einDisplayText — Anzeige folgt dem Umlaut-Schalter', () => {
  it('deaktiviert: jedes Umlaut-Initial transliteriert, Anzeige == Barcode-Inhalt, 16 Zeichen', () => {
    useConfig({ UMLAUTE_IM_BARCODE: 'false' });
    for (const u of ['Ä', 'Ö', 'Ü', 'ä', 'ö', 'ü', 'ß']) {
      const val = values({ vorname: u + 'nna', nachname: 'Müller' });
      const [content] = barCodeTextAndLabel(val, state, NOW);
      const displayed = einDisplayText(val, state, NOW);
      expect(displayed, u).toBe(content);
      expect([...displayed].length, u).toBe(16);
      expect(/[ÄÖÜäöüß]/.test(displayed), u).toBe(false);
    }
  });

  it('aktiviert (Default): Anzeige roh wie einText, Ini behält Umlaute', () => {
    useConfig();
    const val = values({ vorname: 'Änna', nachname: 'Ökar' });
    expect(einDisplayText(val, state, NOW)).toBe(einText(val, state, NOW));
    expect(einDisplayParts(val, state, NOW).ini).toBe('ÄÖ');
    expect(einDisplayText(val, state, NOW)).toBe(barCodeTextAndLabel(val, state, NOW)[0]);
  });

  it('Code 39/39ext: Anzeige wie Barcode transliteriert — auch mit Flag true', () => {
    for (const typ of ['CODE39', 'CODE39EXT']) {
      useConfig({ BARCODE_TYP: typ, UMLAUTE_IM_BARCODE: 'true' });
      const val = values({ vorname: 'Änna', nachname: 'Ökar' });
      expect(einDisplayText(val, state, NOW)).toBe(barCodeTextAndLabel(val, state, NOW)[0]);
      expect(einBoxNoteText()).not.toBeNull();
    }
  });

  it('QR: Anzeige roh bei Flag true (UTF-8 im QR), transliteriert bei false', () => {
    useConfig({ BARCODE_TYP: 'QR', UMLAUTE_IM_BARCODE: 'true' });
    const val = values({ vorname: 'Änna', nachname: 'Ökar' });
    expect(einDisplayText(val, state, NOW)).toBe(barCodeTextAndLabel(val, state, NOW)[0]);
    expect(einDisplayParts(val, state, NOW).ini).toBe('ÄÖ');
    expect(einBoxNoteText()).toBeNull();

    useConfig({ BARCODE_TYP: 'QR', UMLAUTE_IM_BARCODE: 'false' });
    expect(einDisplayText(val, state, NOW)).toBe(barCodeTextAndLabel(val, state, NOW)[0]);
    expect(einBoxNoteText()).not.toBeNull();
  });
});

describe('Barcode-Modusregel (Phase 3) — Tastatur-Whitelist statt Latin-1-Kept', () => {
  const v = (vorname: string, nachname = 'Müller') => values({ vorname, nachname });

  it('Modus A: Nicht-Tastatur-Latin-1-Initialen werden transliteriert (É→E), Anzeige == Code', () => {
    useConfig(); // Modus A: Code128 + UMLAUTE_IM_BARCODE=true (Default)
    // Vorher blieb É roh im Barcode (gesamtes Latin-1 blieb roh) — das Gerät
    // kann É nicht eingeben. Jetzt: É→E in Code UND Anzeige.
    const val = v('Émile');
    const [content] = barCodeTextAndLabel(val, state, NOW);
    expect(content).toBe('DU0002135091EM26');
    expect(einDisplayText(val, state, NOW)).toBe(content);
    expect([...content].length).toBe(16);
  });

  it('Modus A: Ł/Š/Ā-Initialen transliteriert in Code UND Anzeige (der heutige Warnfall entfällt)', () => {
    useConfig();
    for (const [name, ini] of [
      ['Łukasz', 'L'],
      ['Šimon', 'S'],
      ['Āboliņš', 'A'],
    ] as const) {
      const val = v(name);
      const [content] = barCodeTextAndLabel(val, state, NOW);
      expect(content.startsWith('DU0002135091' + ini), name).toBe(true);
      expect(einDisplayText(val, state, NOW), name).toBe(content);
      expect([...content].length, name).toBe(16);
    }
  });

  it('Modus A: Umlaute und ß bleiben roh (Whitelist)', () => {
    useConfig();
    const val = v('Änne', 'Öztürk');
    const [content] = barCodeTextAndLabel(val, state, NOW);
    expect(content).toBe('DU0002135091ÄÖ26');
    expect(einDisplayText(val, state, NOW)).toBe(content);
  });

  it('Modus B: auch Umlaute transliteriert, Anzeige == Code', () => {
    useConfig({ UMLAUTE_IM_BARCODE: 'false' });
    const val = v('Änne', 'Öztürk');
    const [content] = barCodeTextAndLabel(val, state, NOW);
    expect(content).toBe('DU0002135091AO26');
    expect(einDisplayText(val, state, NOW)).toBe(content);
  });

  it('griechische/kyrillische Initialen werden blockiert (not-device)', () => {
    useConfig();
    for (const name of ['Δημήτρης', 'Жуков']) {
      const val = v(name);
      expect(initialProblem(name[0]), name).toBe('not-device');
      expect(initialsPassLetterCheck(val), name).toBe(false);
      expect(isEinValid(val, state), name).toBe(false);
    }
    expect(initialProblem('7')).toBe('not-letter');
    expect(initialProblem('É')).toBeNull(); // transliterierbar → erlaubt
  });

  it('leere Mappings (£→"") blockieren als Code-Zeichen (Längenerhalt)', () => {
    useConfig();
    expect(codeCharsConform('0£1')).toBe(false); // TRANSLIT['£'] = '' würde die EIN-Länge brechen
    expect(initialProblem('£')).toBe('not-letter'); // £ ist kein Buchstabe
  });

  it('Upstream-Codes mit nicht abbildbaren Zeichen härten isEinValid (streng)', () => {
    useConfig();
    const badState: StreetcodeState = {
      ...state,
      street: { name: 'Bergische Straße', code: '021Δ5' },
    };
    const val = v('Jörg', 'Gross');
    expect(codeCharsConform('021Δ5')).toBe(false);
    expect(isEinValid(val, badState)).toBe(false);
    expect(isEinValid(val, state)).toBe(true); // Kontrollfall: normale Codes ok
  });

  it('validateField meldet not-device differenziert und Code-Probleme am Feld', () => {
    useConfig();
    expect(validateField('vorname', v('Δημήτρης'), state)).toMatch(
      /am Codiergerät eingegeben werden können/,
    );
    expect(validateField('vorname', v('7abc'), state)).toBe(
      'Vorname muss mit einem Buchstaben beginnen',
    );
    const badState: StreetcodeState = { ...state, street: { name: 'x', code: '021Δ5' } };
    const withStreet = values({
      vorname: 'Jörg',
      nachname: 'Gross',
      ort: 'Düsselburg',
      strasse: 'Bergische Straße',
    });
    expect(validateField('strasse', withStreet, badState)).toMatch(/Code für diese Straße/);
  });
});
