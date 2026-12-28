/**
 * Fehlerbericht-Mail — draft body and mailto: URI (client/src/errorMail.ts).
 * Bei mehreren Fahrrad/Anhänger-Einträgen trägt der Entwurf einen Block je
 * Rad (Überschrift „--- Fahrrad/Anhänger n ---“), bei einem Rad bleibt das
 * bisherige Format ohne Block-Überschrift. Pure functions, no CONFIG / DOM /
 * clock needed.
 */

import { describe, expect, it } from 'vitest';

import { buildErrorMailBody, buildErrorMailto } from '../../client/src/errorMail.js';
import { emptyBike } from '../../client/src/values.js';
import type { BikeEntry, FormValues } from '../../client/src/values.js';

const CTX = { to: 'codierung@beispielstadt.invalid', version: '1.0.5', url: 'https://example.invalid/' };

function bike(overrides: Partial<BikeEntry> = {}): BikeEntry {
  return { ...emptyBike(), ...overrides };
}

/** Owner-Overrides (vorname…mitglied, bikes) landen am FormValues, alle
 *  übrigen (marke…anhaenger) am ersten BikeEntry. */
function values(overrides: Partial<FormValues> & Partial<BikeEntry> = {}): FormValues {
  const { vorname, nachname, ort, strasse, hausnr, mitglied, bikes, ...bikeRest } = overrides;
  return {
    vorname: vorname ?? 'Erika',
    nachname: nachname ?? 'Mustermann',
    ort: ort ?? 'Beispielstadt',
    strasse: strasse ?? 'Hauptstraße',
    hausnr: hausnr ?? '12a',
    mitglied: mitglied ?? true,
    bikes: bikes ?? [
      {
        ...emptyBike(),
        marke: 'Velo',
        modell: 'City 7',
        farbe: 'rot',
        typ: 'Trekkingrad',
        art: 'Trapezrahmen',
        schaltung: 'Kette',
        anzGaenge: '21',
        rahmenNummern: [{ rahmenNr: 'R-12345', nrPos: 'Sattelrohr' }],
        akku: true,
        ...bikeRest,
      },
    ],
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
    expect(body).toContain('Rahmenform: Trapezrahmen');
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

  it('carries one block per bike with header lines for multi-bike orders', () => {
    const body = buildErrorMailBody(
      values({
        bikes: [
          bike({ marke: 'Velo', rahmenNummern: [{ rahmenNr: 'R-1', nrPos: 'Sattelrohr' }] }),
          bike({ marke: 'Rad2', anhaenger: true }),
        ],
      }),
      CTX,
    );
    expect(body).toContain('--- Fahrrad/Anhänger 1 ---');
    expect(body).toContain('--- Fahrrad/Anhänger 2 ---');
    expect(body).toContain('Marke: Velo');
    expect(body).toContain('Marke: Rad2');
    expect(body).toContain('Rahmennummer: R-1 (Sattelrohr)');
    expect(body).toContain('Anhänger: ja');
    // owner rows appear once, not per bike
    expect(body.match(/Ort: Beispielstadt/g)).toHaveLength(1);
    expect(body.match(/ADFC-Mitglied: ja/g)).toHaveLength(1);
  });

  it('keeps the single-bike format without block headers for one entry', () => {
    const body = buildErrorMailBody(values(), CTX);
    expect(body).not.toContain('--- Fahrrad/Anhänger 1 ---');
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
