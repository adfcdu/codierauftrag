/**
 * QR-URLs — Encoding (Fragment `#v=…`) und Decoding inkl. Legacy-Formate
 * (client/src/qr.ts). Alte Query-Parameter-URLs (z. B. von früheren
 * Ausdrucken) und alte Fragment-URLs müssen weiter dekodierbar bleiben:
 * Parameter entfernter Felder (Kaufblock) werden als unbekannt ignoriert,
 * ein altes `typ=Anhänger` mappt auf den Anhänger-Toggle. Reine Funktionen,
 * kein CONFIG / DOM / Clock nötig (`__APP_VERSION__` kommt aus der
 * vitest-Config).
 */

import { describe, expect, it } from 'vitest';

import { decodeLocation, encodeFragment, encodeUrl } from '../../client/src/qr.js';
import type { FormValues } from '../../client/src/values.js';

/** Stand-in for the Location pick decodeLocation expects (no DOM in node). */
function loc(search: string, hash = ''): Parameters<typeof decodeLocation>[0] {
  return { search, hash };
}

describe('encodeFragment / encodeUrl — current fragment format', () => {
  it('writes the version marker, all text fields and set checkboxes', () => {
    const fragment = encodeFragment({ vorname: 'Erika', mitglied: true });
    expect(fragment.startsWith('#v=')).toBe(true);
    expect(fragment).toContain('vorname=Erika');
    expect(fragment).toContain('mitglied=1');
    // unset checkboxes stay absent, unset text fields encode as empty
    expect(fragment).not.toContain('anhaenger');
    expect(fragment).toContain('typ=');
  });

  it('prefixes the base URL in encodeUrl', () => {
    expect(encodeUrl('https://example.invalid/', { vorname: 'Erika' })).toBe(
      'https://example.invalid/' + encodeFragment({ vorname: 'Erika' }),
    );
  });
});

describe('decodeLocation — current fragment format round-trip', () => {
  it('round-trips a fully filled bike form', () => {
    const values: Partial<FormValues> = {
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
      akku: true,
    };
    expect(decodeLocation(loc('', encodeFragment(values)))).toEqual({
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
      akku: true,
    });
  });

  it('round-trips multiple frame-number rows including an empty middle row', () => {
    const values: Partial<FormValues> = {
      rahmenNummern: [
        { rahmenNr: 'R-1', nrPos: 'Sattelrohr' },
        { rahmenNr: '', nrPos: '' },
        { rahmenNr: 'R-3', nrPos: '' },
      ],
    };
    const fragment = encodeFragment(values);
    // repeated params, both values per row — also the empty ones
    expect(fragment).toContain('rahmenNr=R-1&nrPos=Sattelrohr');
    expect(fragment).toContain('rahmenNr=&nrPos=');
    expect(fragment).toContain('rahmenNr=R-3&nrPos=');
    expect(decodeLocation(loc('', fragment))).toEqual({
      vorname: '',
      nachname: '',
      ort: '',
      strasse: '',
      hausnr: '',
      marke: '',
      modell: '',
      farbe: '',
      typ: '',
      art: '',
      schaltung: '',
      anzGaenge: '',
      rahmenNummern: [
        { rahmenNr: 'R-1', nrPos: 'Sattelrohr' },
        { rahmenNr: '', nrPos: '' },
        { rahmenNr: 'R-3', nrPos: '' },
      ],
    });
  });

  it('zips repeated params row-wise — both values per row, empty ones included', () => {
    // Vertrag des Encoders: je Zeile ein rahmenNr/nrPos-Paar, leere Werte
    // werden mitgeschrieben — so bleiben die Paare positionsweise aligned.
    const decoded = decodeLocation(
      loc(
        '',
        '#v=1.0.8&rahmenNr=R-1&nrPos=Sattelrohr&rahmenNr=R-2&nrPos=&rahmenNr=&nrPos=Steuerrohr',
      ),
    );
    expect(decoded?.rahmenNummern).toEqual([
      { rahmenNr: 'R-1', nrPos: 'Sattelrohr' },
      { rahmenNr: 'R-2', nrPos: '' },
      { rahmenNr: '', nrPos: 'Steuerrohr' },
    ]);
  });

  it('round-trips the anhaenger toggle while typ stays empty', () => {
    expect(decodeLocation(loc('', encodeFragment({ marke: 'Velo', anhaenger: true })))).toEqual({
      vorname: '',
      nachname: '',
      ort: '',
      strasse: '',
      hausnr: '',
      marke: 'Velo',
      modell: '',
      farbe: '',
      typ: '',
      art: '',
      schaltung: '',
      anzGaenge: '',
      anhaenger: true,
    });
  });
});

describe('decodeLocation — legacy query-param URLs', () => {
  it('decodes a full old URL, maps typ=Anhänger onto the toggle, ignores the Kaufblock params', () => {
    const decoded = decodeLocation(
      loc(
        '?vorname=Erika&nachname=Mustermann&ort=Beispielstadt&strasse=Hauptstra%C3%9Fe' +
          '&hausnr=12a&marke=Velo&modell=City+7&farbe=rot&typ=Anh%C3%A4nger&art=Damenrad' +
          '&schaltung=Kette&anzGaenge=21&rahmenNr=R-12345&nrPos=Sattelrohr' +
          '&verkaeufer=Zweirad+Meier&kaufOrt=Beispielstadt&kaufDatum=15.06.2016' +
          '&mitglied=on&akku=on&beleg=on',
      ),
    );
    expect(decoded).toEqual({
      vorname: 'Erika',
      nachname: 'Mustermann',
      ort: 'Beispielstadt',
      strasse: 'Hauptstraße',
      hausnr: '12a',
      marke: 'Velo',
      modell: 'City 7',
      farbe: 'rot',
      art: 'Damenrad',
      schaltung: 'Kette',
      anzGaenge: '21',
      rahmenNummern: [{ rahmenNr: 'R-12345', nrPos: 'Sattelrohr' }],
      mitglied: true,
      akku: true,
      anhaenger: true,
    });
  });

  it('maps a legacy typ=Anhängers onto the toggle — percent-encoded and raw umlaut', () => {
    expect(decodeLocation(loc('?typ=Anh%C3%A4nger'))).toEqual({ anhaenger: true });
    expect(decodeLocation(loc('?typ=Anhänger'))).toEqual({ anhaenger: true });
    expect(decodeLocation(loc('?typ=+Anhänger+'))).toEqual({ anhaenger: true });
  });

  it('keeps a legacy bike typ as a plain string', () => {
    expect(decodeLocation(loc('?typ=Trekkingrad'))).toEqual({ typ: 'Trekkingrad' });
  });

  it('reads legacy checkboxes by presence alone, whatever the value', () => {
    expect(decodeLocation(loc('?mitglied=&akku=0&ebike=on&carbonRahmen=1'))).toEqual({
      mitglied: true,
      akku: true,
      ebike: true,
      carbonRahmen: true,
    });
  });

  it('ignores unknown params — fields of older app versions (Kaufblock) in any date format', () => {
    expect(
      decodeLocation(
        loc('?vorname=Erika&kaufDatum=15.06.2016&verkaeufer=Zweirad+Meier&kaufOrt=Beispielstadt&beleg=on'),
      ),
    ).toEqual({ vorname: 'Erika' });
    expect(decodeLocation(loc('?vorname=Erika&kaufDatum=2016-06-15&beleg=1'))).toEqual({
      vorname: 'Erika',
    });
  });
});

describe('decodeLocation — legacy fragment URLs', () => {
  it('decodes an old #v=… fragment with raw umlauts and maps typ=Anhänger', () => {
    const decoded = decodeLocation(
      loc(
        '',
        '#v=1.0.7&vorname=Erika&strasse=Hauptstraße&typ=Anhänger&kaufDatum=2016-06-15&mitglied=1',
      ),
    );
    expect(decoded).toEqual({
      vorname: 'Erika',
      strasse: 'Hauptstraße',
      anhaenger: true,
      mitglied: true,
    });
  });
});

describe('decodeLocation — no form data', () => {
  it('returns null for empty locations and fragments without the v= marker', () => {
    expect(decodeLocation(loc(''))).toBeNull();
    expect(decodeLocation(loc('?'))).toBeNull();
    expect(decodeLocation(loc('', '#vorname=Erika'))).toBeNull();
  });
});
