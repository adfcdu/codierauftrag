/**
 * QR-URLs — Encoding (Fragment `#v=…`) und Decoding inkl. Legacy-Formate
 * (client/src/qr.ts). Alte Query-Parameter-URLs (z. B. von früheren
 * Ausdrucken) und alte Fragment-URLs müssen weiter dekodierbar bleiben:
 * Parameter entfernter Felder (Kaufblock) werden als unbekannt ignoriert,
 * ein altes `typ=Anhänger` mappt auf den Anhänger-Toggle. Mehrrad-Encoding:
 * Eigentümer-Felder und das ERSTE Rad bleiben auf den flachen Parameternamen
 * (Alt-Versionen lesen sie weiter), jedes weitere Rad bekommt den
 * indizierten Präfix `b{i}_`. Reine Funktionen, kein CONFIG / DOM / Clock
 * nötig (`__APP_VERSION__` kommt aus der vitest-Config).
 */

import { describe, expect, it } from 'vitest';

import { decodeLocation, encodeFragment, encodeUrl } from '../../client/src/qr.js';
import { emptyBike, MAX_BIKES } from '../../client/src/values.js';
import type { BikeEntry, FormValues } from '../../client/src/values.js';

/** Stand-in for the Location pick decodeLocation expects (no DOM in node). */
function loc(search: string, hash = ''): Parameters<typeof decodeLocation>[0] {
  return { search, hash };
}

describe('encodeFragment / encodeUrl — current fragment format', () => {
  it('writes the version marker, all owner fields and set checkboxes', () => {
    const fragment = encodeFragment({ vorname: 'Erika', mitglied: true });
    expect(fragment.startsWith('#v=')).toBe(true);
    expect(fragment).toContain('vorname=Erika');
    expect(fragment).toContain('mitglied=1');
    // the first bike always lands on the flat names (empty when absent),
    // unset checkboxes stay absent
    expect(fragment).toContain('marke=');
    expect(fragment).toContain('typ=');
    expect(fragment).not.toContain('anhaenger');
  });

  it('prefixes the base URL in encodeUrl', () => {
    expect(encodeUrl('https://example.invalid/', { vorname: 'Erika' })).toBe(
      'https://example.invalid/' + encodeFragment({ vorname: 'Erika' }),
    );
  });

  it('puts additional bikes on the indexed b{i}_ prefix', () => {
    const fragment = encodeFragment({
      bikes: [
        { ...emptyBike(), marke: 'Rad1' },
        { ...emptyBike(), marke: 'Rad2', anhaenger: true },
      ],
    });
    expect(fragment).toContain('marke=Rad1');
    expect(fragment).toContain('b1_marke=Rad2');
    expect(fragment).toContain('b1_anhaenger=1');
    expect(fragment).not.toContain('b2_');
  });

  it('caps the encoding at MAX_BIKES', () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ ...emptyBike(), marke: `Rad${i + 1}` }));
    const fragment = encodeFragment({ bikes: many });
    expect(fragment).toContain('b2_marke=Rad3');
    expect(fragment).not.toContain('b3_');
    expect(MAX_BIKES).toBe(3);
  });
});

describe('decodeLocation — current fragment format round-trip', () => {
  it('round-trips a fully filled single-bike form', () => {
    const bike: BikeEntry = {
      marke: 'Velo',
      modell: 'City 7',
      farbe: 'rot',
      typ: 'Trekkingrad',
      art: 'Damenrad',
      schaltung: 'Kette',
      anzGaenge: '21',
      rahmenNummern: [{ rahmenNr: 'R-12345', nrPos: 'Sattelrohr' }],
      ebike: false,
      carbonRahmen: false,
      akku: true,
      anhaenger: false,
    };
    const values: Partial<FormValues> = {
      vorname: 'Erika',
      nachname: 'Mustermann',
      ort: 'Beispielstadt',
      strasse: 'Hauptstraße',
      hausnr: '12a',
      mitglied: true,
      bikes: [bike],
    };
    expect(decodeLocation(loc('', encodeFragment(values)))).toEqual({
      vorname: 'Erika',
      nachname: 'Mustermann',
      ort: 'Beispielstadt',
      strasse: 'Hauptstraße',
      hausnr: '12a',
      mitglied: true,
      bikes: [bike],
    });
  });

  it('round-trips multiple bikes with distinct data and toggles', () => {
    const bikes: BikeEntry[] = [
      { ...emptyBike(), marke: 'Velo', rahmenNummern: [{ rahmenNr: 'R-1', nrPos: 'Sattelrohr' }] },
      { ...emptyBike(), marke: 'Rad2', anhaenger: true, rahmenNummern: [{ rahmenNr: 'R-2', nrPos: '' }] },
      { ...emptyBike(), marke: 'Rad3', carbonRahmen: true },
    ];
    const fragment = encodeFragment({ vorname: 'Erika', bikes });
    expect(fragment).toContain('b1_marke=Rad2');
    expect(fragment).toContain('b2_marke=Rad3');
    expect(fragment).toContain('b1_rahmenNr=R-2');
    const decoded = decodeLocation(loc('', fragment));
    expect(decoded?.vorname).toBe('Erika');
    expect(decoded?.bikes).toEqual(bikes);
  });

  it('round-trips multiple frame-number rows including an empty middle row', () => {
    const values: Partial<FormValues> = {
      bikes: [
        {
          ...emptyBike(),
          rahmenNummern: [
            { rahmenNr: 'R-1', nrPos: 'Sattelrohr' },
            { rahmenNr: '', nrPos: '' },
            { rahmenNr: 'R-3', nrPos: '' },
          ],
        },
      ],
    };
    const fragment = encodeFragment(values);
    // repeated params, both values per row — also the empty ones
    expect(fragment).toContain('rahmenNr=R-1&nrPos=Sattelrohr');
    expect(fragment).toContain('rahmenNr=&nrPos=');
    expect(fragment).toContain('rahmenNr=R-3&nrPos=');
    expect(decodeLocation(loc('', fragment))?.bikes?.[0]?.rahmenNummern).toEqual([
      { rahmenNr: 'R-1', nrPos: 'Sattelrohr' },
      { rahmenNr: '', nrPos: '' },
      { rahmenNr: 'R-3', nrPos: '' },
    ]);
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
    expect(decoded?.bikes?.[0]?.rahmenNummern).toEqual([
      { rahmenNr: 'R-1', nrPos: 'Sattelrohr' },
      { rahmenNr: 'R-2', nrPos: '' },
      { rahmenNr: '', nrPos: 'Steuerrohr' },
    ]);
  });

  it('round-trips the anhaenger toggle while typ stays empty', () => {
    const decoded = decodeLocation(
      loc('', encodeFragment({ bikes: [{ ...emptyBike(), marke: 'Velo', anhaenger: true }] })),
    );
    expect(decoded?.bikes).toEqual([{ ...emptyBike(), marke: 'Velo', anhaenger: true }]);
  });

  it('fills gaps between indexed bikes with empty entries (index = param index)', () => {
    const decoded = decodeLocation(loc('', '#v=1.0.8&marke=Rad1&b2_marke=Rad3'));
    expect(decoded?.bikes).toEqual([
      { ...emptyBike(), marke: 'Rad1' },
      emptyBike(),
      { ...emptyBike(), marke: 'Rad3' },
    ]);
  });

  it('ignores indexed params beyond MAX_BIKES', () => {
    expect(decodeLocation(loc('', '#v=1.0.8&vorname=Erika&b3_marke=Rad4'))).toEqual({
      vorname: 'Erika',
    });
  });
});

describe('decodeLocation — legacy query-param URLs', () => {
  it('decodes a full old URL into bikes[0], maps typ=Anhänger onto the toggle, ignores the Kaufblock params', () => {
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
      mitglied: true,
      bikes: [
        {
          marke: 'Velo',
          modell: 'City 7',
          farbe: 'rot',
          typ: '',
          art: 'Damenrad',
          schaltung: 'Kette',
          anzGaenge: '21',
          rahmenNummern: [{ rahmenNr: 'R-12345', nrPos: 'Sattelrohr' }],
          ebike: false,
          carbonRahmen: false,
          akku: true,
          anhaenger: true,
        },
      ],
    });
  });

  it('maps a legacy typ=Anhängers onto the toggle — percent-encoded and raw umlaut', () => {
    for (const search of ['?typ=Anh%C3%A4nger', '?typ=Anhänger', '?typ=+Anhänger+']) {
      expect(decodeLocation(loc(search))).toEqual({
        bikes: [{ ...emptyBike(), anhaenger: true }],
      });
    }
  });

  it('keeps a legacy bike typ as a plain string', () => {
    expect(decodeLocation(loc('?typ=Trekkingrad'))).toEqual({
      bikes: [{ ...emptyBike(), typ: 'Trekkingrad' }],
    });
  });

  it('reads legacy checkboxes by presence alone, whatever the value', () => {
    expect(decodeLocation(loc('?mitglied=&akku=0&ebike=on&carbonRahmen=1'))).toEqual({
      mitglied: true,
      bikes: [{ ...emptyBike(), akku: true, ebike: true, carbonRahmen: true }],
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
      mitglied: true,
      bikes: [{ ...emptyBike(), anhaenger: true }],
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
