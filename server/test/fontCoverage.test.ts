/**
 * Generiertes Coverage-Modul (client/src/generated/fontCoverage.ts) — die
 * druckbare Zeichenmenge als Single Source of Truth.
 *
 * Das Modul wird von scripts/build-fonts.py aus der Source-cmap generiert
 * (scripts/font-src/Roboto-var.ttf ∩ UNION-Range); dieses Testspiegel das
 * Pflichtzeichen-Gate aus dem Python-Skript, damit es auch in CI ohne
 * fontTools grün bleibt. Die Matrix ist bewusst dupliziert: Änderungen an
 * einer Seite müssen auf beiden Seiten nachvollzogen werden.
 */

import { describe, expect, it } from 'vitest';

import {
  PRINTABLE_RANGES,
  firstUnprintableCodePoint,
  isPrintableCodePoint,
} from '../../client/src/generated/fontCoverage.js';

const REQUIRED: Record<string, string> = {
  Deutsch: 'ÄÖÜäöüß',
  'WinAnsi-Extras': 'ŠšŽžŒœŸ€„“–—…',
  Türkisch: 'ŞşĞğİıÇç',
  Polnisch: 'ŁłŃńŚśŹźŻżĄąĘę',
  'Weitere EU': 'ČčĚěŘřŮůŐőŰűĐđĀāĒēĪīŪūĽľ',
  'Capital sharp s': 'ẞ',
  'Griechisch (monotonisch)': 'ΑΒΓΔαβγδάέήίόύώ',
  Kyrillisch: 'АБВГДЖЗИІабвгджзиі',
};

const EXPECTED_ABSENT: Record<string, number> = {
  'polytonisches Griechisch U+1F00': 0x1f00,
  'CJK U+5C71': 0x5c71,
  'Emoji U+1F6B2': 0x1f6b2,
  'Pfeil U+2192': 0x2192,
  'kombinierendes U+0308': 0x0308,
  'Kyrillisch U+052F': 0x052f,
};

describe('client/src/generated/fontCoverage.ts', () => {
  it('PRINTABLE_RANGES ist sortiert, überlappungsfrei und plausibel', () => {
    expect(PRINTABLE_RANGES.length).toBeGreaterThan(50);
    for (let i = 0; i < PRINTABLE_RANGES.length; i++) {
      const [lo, hi] = PRINTABLE_RANGES[i];
      expect(lo).toBeLessThanOrEqual(hi);
      if (i > 0) {
        const [, prevHi] = PRINTABLE_RANGES[i - 1];
        expect(lo).toBeGreaterThan(prevHi + 1); // sortiert + nicht adjacent (komprimiert)
      }
    }
  });

  it('enthält alle Pflichtzeichen der Testmatrix', () => {
    for (const [label, chars] of Object.entries(REQUIRED)) {
      for (const ch of chars) {
        expect(isPrintableCodePoint(ch.codePointAt(0)!), `${label}: ${ch}`).toBe(true);
      }
    }
  });

  it('enthält die dokumentierten Lücken nicht', () => {
    for (const [label, cp] of Object.entries(EXPECTED_ABSENT)) {
      expect(isPrintableCodePoint(cp), label).toBe(false);
    }
  });

  it('grenzet ASCII und Kontrollzeichen korrekt ab', () => {
    expect(isPrintableCodePoint(0x20)).toBe(true); // Space
    expect(isPrintableCodePoint(0x7e)).toBe(true); // ~
    expect(isPrintableCodePoint(0x1f)).toBe(false); // Kontrolle
    expect(isPrintableCodePoint(0x7f)).toBe(false); // DEL
    expect(isPrintableCodePoint(0xa0)).toBe(true); // NBSP
    expect(isPrintableCodePoint(0x00)).toBe(false);
  });

  it('firstUnprintableCodePoint findet das erste nicht druckbare Zeichen', () => {
    expect(firstUnprintableCodePoint('Müller')).toBeNull();
    expect(firstUnprintableCodePoint('Şahin-Łukasz')).toBeNull();
    expect(firstUnprintableCodePoint('Δημήτρης')).toBeNull();
    expect(firstUnprintableCodePoint('山田')).toBe(0x5c71);
    expect(firstUnprintableCodePoint('ok 🚲')).toBe(0x1f6b2); // Surrogate-Paar = ein Codepoint
    expect(firstUnprintableCodePoint('Ä')).toBe(0x0308); // vor NFC-Normalisierung
  });
});
