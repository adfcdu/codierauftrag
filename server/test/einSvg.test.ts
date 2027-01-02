/**
 * EIN-Anzeige als SVG-Pfade (client/src/form/einSvg.ts + generiertes
 * client/src/generated/einGlyphs.ts).
 *
 * Hintergrund: Die Matrix-Sans-Print-Punktmatrix wurde als Font-Text je nach
 * Browser/Zoom unterschiedlich gerastert (Hinting/Grid-Fitting → weißer
 * Strich in Firefox/LibreWolf, ungleichmäßige Punktreihen in Chromium).
 * Die SVG-Pfade umgeht das; dieser Test spiegelt das Deckungs-Gate aus
 * scripts/build-ein-glyphs.py (Whitelist aus ein.ts ↔ generierte Glyphen),
 * damit es in CI ohne fontTools grün bleibt, und prüft die Layout-Mathematik.
 */

import { describe, expect, it } from 'vitest';

import { RAW_CHARS_ASCII, RAW_CHARS_KEEP_UMLAUTS } from '../../client/src/ein.js';
import { EIN_BAND_BOTTOM, EIN_BAND_TOP, EIN_GLYPH_MISSING, EIN_GLYPHS, EIN_UPM } from '../../client/src/generated/einGlyphs.js';
import { EIN_TRACKING, einSvgLayout } from '../../client/src/form/einSvg.js';

describe('einGlyphs — Deckung des Display-Alphabets', () => {
  it('jede Whitelist-Klasse hat eine Glyphe oder ist als fehlend deklariert', () => {
    for (const ch of RAW_CHARS_KEEP_UMLAUTS) {
      const covered = EIN_GLYPHS[ch] !== undefined || EIN_GLYPH_MISSING.includes(ch);
      expect(covered, `keine Glyphe für ${JSON.stringify(ch)}`).toBe(true);
    }
  });

  it('RAW_CHARS_ASCII (Modus B) ist vollständig abgedeckt', () => {
    for (const ch of RAW_CHARS_ASCII) {
      expect(EIN_GLYPHS[ch] !== undefined || EIN_GLYPH_MISSING.includes(ch)).toBe(true);
    }
  });

  it('die Font deckt die Whitelist vollständig ab (keine Missing-Liste)', () => {
    expect(EIN_GLYPH_MISSING).toEqual([]);
  });

  it('Glyphen-Metriken sind plausibel (upm 1000, Advance > 0, BBox in Font-Einheiten)', () => {
    expect(EIN_UPM).toBe(1000);
    for (const [ch, g] of Object.entries(EIN_GLYPHS)) {
      expect(g.adv, `Advance von ${ch}`).toBeGreaterThan(0);
      if (g.d !== '') {
        expect(g.xMax, `xMax von ${ch}`).toBeGreaterThan(g.xMin);
        expect(g.yMax, `yMax von ${ch}`).toBeGreaterThan(g.yMin);
      }
    }
  });
});

describe('einSvgLayout', () => {
  it('ein Path pro Zeichen, Pen-Position mit Tracking zwischen den Zeichen', () => {
    const layout = einSvgLayout('DU');
    expect(layout.paths).toHaveLength(2);
    expect(layout.paths[0].x).toBe(0);
    expect(layout.paths[1].x).toBe(EIN_GLYPHS['D'].adv + EIN_TRACKING);
    expect(layout.missing).toEqual([]);
  });

  it('kein Tracking nach dem letzten Zeichen: viewBox endet an der letzten Glyphe', () => {
    const layout = einSvgLayout('DU');
    const last = EIN_GLYPHS['U'];
    const lastRight = layout.paths[1].x + last.xMax;
    const [, , w] = layout.viewBox.split(' ').map(Number);
    const x0 = Number(layout.viewBox.split(' ')[0]);
    // viewBox = [minX−PAD, …, maxX−minX+2·PAD] → rechte Kante = lastRight + PAD
    expect(x0 + w).toBeCloseTo(lastRight + 40, 6);
  });

  it('festes vertikales Band: viewBox-y/-Höhe hängt nicht vom String ab', () => {
    // Grundzeichen zentriert, Umlaut-Punkte ragen oben ins Band hinein;
    // die Streifen-Höhe springt beim Tippen nicht (CSS: .ein-strip height).
    const vb = (s: string): number[] => einSvgLayout(s).viewBox.split(' ').map(Number);
    const a = vb('A');
    const umlaut = vb('Ä');
    const digits = vb('DU0021350910Ä26');
    expect(umlaut[1]).toBe(a[1]);
    expect(umlaut[3]).toBe(a[3]);
    expect(digits[1]).toBe(a[1]);
    expect(digits[3]).toBe(a[3]);
    // Band deckt die Font-Metriken ab: Ä-Punkte (yMin −898) passen hinein,
    // Caps (−700..0) sind vertikal zentriert (Unterkante spiegelt die
    // Cap-Mitte: EIN_BAND_BOTTOM == −EIN_BAND_TOP − 700).
    expect(a[1]).toBe(EIN_BAND_TOP);
    expect(a[1] + a[3]).toBe(EIN_BAND_BOTTOM);
    expect(EIN_BAND_TOP).toBeLessThanOrEqual(-898);
    expect(-700 - EIN_BAND_TOP).toBe(EIN_BAND_BOTTOM);
  });

  it('Leerzeichen tragen keine Tinte zur BBox bei, aber Advance + Tracking', () => {
    const withSpace = einSvgLayout('D D');
    const without = einSvgLayout('DD');
    expect(withSpace.paths).toHaveLength(3);
    expect(withSpace.paths[2].x).toBeGreaterThan(without.paths[1].x);
  });

  it('unbekannte Zeichen: missing-Liste + Fallback-Advance, kein Path', () => {
    const layout = einSvgLayout('A🙂B');
    expect(layout.missing).toEqual(['🙂']);
    expect(layout.paths).toHaveLength(2);
    expect(layout.paths[1].x).toBe(EIN_GLYPHS['A'].adv + EIN_TRACKING + 600 + EIN_TRACKING);
  });

  it('leerer Text: degenerierte viewBox, keine Paths', () => {
    const layout = einSvgLayout('');
    expect(layout.paths).toHaveLength(0);
    expect(layout.viewBox).toBe('0 0 1 1');
  });

  it('realistische EIN: 15 Zeichen, durchgehende Folge ohne Gruppenlücken', () => {
    const layout = einSvgLayout('DU0021350910Ä26');
    expect(layout.paths).toHaveLength(15);
    expect(layout.missing).toEqual([]);
    // aufeinanderfolgende Pen-Positionen: adv + Tracking, keine Extrazwischenräume
    for (let i = 1; i < layout.paths.length; i++) {
      const prevChar = 'DU0021350910Ä26'[i - 1];
      expect(layout.paths[i].x).toBe(layout.paths[i - 1].x + EIN_GLYPHS[prevChar].adv + EIN_TRACKING);
    }
  });
});
