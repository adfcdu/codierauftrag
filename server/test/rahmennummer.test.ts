/**
 * Rahmennummer-Helfer (client/src/values.ts): rahmenNummerText formt einen
 * Eintrag für PDF und Fehler-Mail, filledRahmenNummern filtert leere Zeilen.
 * Reine Funktionen, kein CONFIG / DOM nötig.
 */

import { describe, expect, it } from 'vitest';

import {
  filledRahmenNummern,
  MAX_RAHMENNUMMERN,
  rahmenNummerText,
} from '../../client/src/values.js';
import type { FormValues } from '../../client/src/values.js';

function values(rahmenNummern: FormValues['rahmenNummern']): FormValues {
  return { rahmenNummern } as FormValues;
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
  it('limits the form to three frame-number rows', () => {
    expect(MAX_RAHMENNUMMERN).toBe(3);
  });
});
