/**
 * Fehlerbericht-Mail — draft body and mailto: URI (client/src/errorMail.ts).
 * Pure functions, no CONFIG / DOM / clock needed.
 */

import { describe, expect, it } from 'vitest';

import { buildErrorMailBody, buildErrorMailto } from '../../client/src/errorMail.js';
import type { FormValues } from '../../client/src/values.js';

const CTX = { to: 'codierung@beispielstadt.invalid', version: '1.0.5', url: 'https://example.invalid/' };

function values(overrides: Partial<FormValues> = {}): FormValues {
  return {
    vorname: 'Erika',
    nachname: 'Mustermann',
    ort: 'Beispielstadt',
    strasse: 'Hauptstraße',
    hausnr: '12a',
    marke: 'Velo',
    modell: 'City 7',
    farbe: 'rot',
    typ: 'Trekkingrad',
    art: 'Damenrad',
    schaltung: 'Kette',
    anzGaenge: '21',
    rahmenNummern: [{ rahmenNr: 'R-12345', nrPos: 'Sattelrohr' }],
    mitglied: true,
    ebike: false,
    carbonRahmen: false,
    akku: true,
    anhaenger: false,
    ...overrides,
  };
}

describe('buildErrorMailBody — content', () => {
  it('lists the text fields and toggles with their German labels', () => {
    const body = buildErrorMailBody(values(), CTX);
    expect(body).toContain('Ort: Beispielstadt');
    expect(body).toContain('Straße: Hauptstraße');
    expect(body).toContain('Marke: Velo');
    expect(body).toContain('Modell: City 7');
    expect(body).toContain('Farbe: rot');
    expect(body).toContain('Radtyp: Trekkingrad');
    expect(body).toContain('Radart: Damenrad');
    expect(body).toContain('Schaltung: Kette');
    expect(body).toContain('Anzahl Gänge: 21');
    expect(body).toContain('Rahmennummer: R-12345 (Sattelrohr)');
    expect(body).toContain('ADFC-Mitglied: ja');
    expect(body).toContain('Pedelec/E-Bike: nein');
    expect(body).toContain('Carbon-Rahmen: nein');
    expect(body).toContain('Akku codieren: ja');
    expect(body).toContain('Anhänger: nein');
  });

  it('never carries Vorname, Nachname or Hausnummer', () => {
    const body = buildErrorMailBody(values(), CTX);
    expect(body).not.toContain('Erika');
    expect(body).not.toContain('Mustermann');
    expect(body).not.toContain('12a');
    // no field rows for the three excluded fields (the header line names them)
    expect(body).not.toContain('Vorname:');
    expect(body).not.toContain('Nachname:');
    expect(body).not.toContain('Hausnummer:');
  });

  it('marks empty text fields as (leer)', () => {
    const body = buildErrorMailBody(values({ marke: '', modell: '   ' }), CTX);
    expect(body).toContain('Marke: (leer)');
    expect(body).toContain('Modell: (leer)');
  });

  it('lists multiple frame-number rows numbered, skipping completely empty rows', () => {
    const body = buildErrorMailBody(
      values({
        rahmenNummern: [
          { rahmenNr: 'R-12345', nrPos: 'Sattelrohr' },
          { rahmenNr: '', nrPos: '' },
          { rahmenNr: 'R-67890', nrPos: 'Steuerrohr' },
        ],
      }),
      CTX,
    );
    expect(body).toContain('Rahmennummer 1: R-12345 (Sattelrohr)');
    expect(body).toContain('Rahmennummer 2: R-67890 (Steuerrohr)');
    expect(body).not.toContain('Rahmennummer 3');
  });

  it('prints a single (leer) line when no frame number carries content', () => {
    const body = buildErrorMailBody(
      values({ rahmenNummern: [{ rahmenNr: '  ', nrPos: '' }] }),
      CTX,
    );
    expect(body).toContain('Rahmennummer: (leer)');
    expect(body).not.toContain('Rahmennummer 1');
  });

  it('carries version and page URL', () => {
    const body = buildErrorMailBody(values(), CTX);
    expect(body).toContain('Version: 1.0.5');
    expect(body).toContain('URL: https://example.invalid/');
  });

  it('uses CRLF line breaks', () => {
    const body = buildErrorMailBody(values(), CTX);
    expect(body).toContain('\r\n');
    expect(body.replace(/\r\n/g, '')).not.toContain('\n');
  });
});

describe('buildErrorMailto — URI', () => {
  it('addresses the recipient and encodes subject and body', () => {
    const href = buildErrorMailto(values(), CTX);
    expect(href.startsWith('mailto:codierung@beispielstadt.invalid?')).toBe(true);
    expect(href).toContain('subject=Fehlerbericht%20Codierauftrag%20V1.0.5');
    expect(href).toContain('body=');
    // no raw spaces or line breaks in the URI
    expect(href).not.toContain(' ');
    expect(href).not.toContain('\n');
  });

  it('round-trips the body through the URI', () => {
    const href = buildErrorMailto(values(), CTX);
    const body = new URLSearchParams(href.slice(href.indexOf('?') + 1)).get('body');
    expect(body).toBe(buildErrorMailBody(values(), CTX));
  });
});
