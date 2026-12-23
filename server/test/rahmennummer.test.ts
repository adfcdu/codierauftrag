/**
 * Rahmennummer- und Fahrrad-Eintrags-Helfer (client/src/values.ts):
 * rahmenNummerText formt einen Eintrag für PDF und Fehler-Mail,
 * filledRahmenNummern filtert leere Zeilen, emptyBike/MAX_BIKES beschreiben
 * den Fahrrad/Anhänger-Eintrag des Mehrrad-Formulars.
 * Reine Funktionen, kein CONFIG / DOM nötig.
 */

import { describe, expect, it } from 'vitest';

import {
  emptyBike,
  filledRahmenNummern,
  MAX_BIKES,
  MAX_RAHMENNUMMERN,
  rahmenNummerText,
} from '../../client/src/values.js';
import type { RahmennummerEntry } from '../../client/src/values.js';

function values(rahmenNummern: RahmennummerEntry[]): { rahmenNummern: RahmennummerEntry[] } {
  return { rahmenNummern };
}

describe('rahmenNummerText', () => {
  it('combines number and position like the PDF prints them', () => {
    expect(rahmenNummerText({ rahmenNr: 'R-12345', nrPos: 'Sattelrohr' })).toBe(
      'R-12345 (Sattelrohr)',
    );
  });

  it('prints just the number when the position is empty', () => {
    expect(rahmenNummerText({ rahmenNr: 'R-12345', nrPos: '' })).toBe('R-12345');
  });

  it('prints just the position when the number is empty — no leading " ("', () => {
    expect(rahmenNummerText({ rahmenNr: '', nrPos: 'Steuerrohr' })).toBe('Steuerrohr');
  });
});

describe('filledRahmenNummern', () => {
  it('keeps rows with any content and drops completely empty rows', () => {
    expect(
      filledRahmenNummern(
        values([
          { rahmenNr: 'R-1', nrPos: '' },
          { rahmenNr: '', nrPos: '' },
          { rahmenNr: '  ', nrPos: ' ' },
          { rahmenNr: '', nrPos: 'Sattelrohr' },
        ]),
      ),
    ).toEqual([
      { rahmenNr: 'R-1', nrPos: '' },
      { rahmenNr: '', nrPos: 'Sattelrohr' },
    ]);
  });

  it('returns an empty array when every row is blank', () => {
    expect(filledRahmenNummern(values([{ rahmenNr: '', nrPos: '' }]))).toEqual([]);
  });
});

describe('MAX_RAHMENNUMMERN', () => {
  it('limits each bike entry to five frame-number rows', () => {
    expect(MAX_RAHMENNUMMERN).toBe(5);
  });
});

describe('emptyBike / MAX_BIKES — the bike/trailer entry of the multi-bike form', () => {
  it('starts with empty fields, cleared toggles and one empty frame-number row', () => {
    expect(emptyBike()).toEqual({
      marke: '',
      modell: '',
      farbe: '',
      typ: '',
      art: '',
      schaltung: '',
      anzGaenge: '',
      rahmenNummern: [{ rahmenNr: '', nrPos: '' }],
      ebike: false,
      carbonRahmen: false,
      akku: false,
      anhaenger: false,
    });
  });

  it('returns a fresh object every call (no shared rahmenNummern array)', () => {
    const a = emptyBike();
    const b = emptyBike();
    expect(a).not.toBe(b);
    expect(a.rahmenNummern).not.toBe(b.rahmenNummern);
  });

  it('limits the form to three bike/trailer entries', () => {
    expect(MAX_BIKES).toBe(3);
  });
});
