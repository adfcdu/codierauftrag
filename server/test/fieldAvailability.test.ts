/**
 * Feld-Abhängigkeiten im Abschnitt „Fahrrad/Anhänger“ (client/src/values.ts
 * → fieldAvailability, maskTrailerIrrelevantFields): bei aktiviertem
 * Anhänger-Toggle werden Radtyp, Radart, Schaltung, Anzahl Gänge,
 * Carbon-Rahmen, Pedelec/E-Bike und Akku codieren ausgeblendet (die
 * Einträge bleiben im DOM erhalten) und ab readForm maskiert, sodass
 * Preis, PDF, QR, EIN und Fehler-Mail sie nicht verarbeiten; „Akku
 * codieren“ setzt zusätzlich ein Pedelec/E-Bike voraus. Reine Funktionen,
 * kein CONFIG/DOM.
 */

import { describe, expect, it } from 'vitest';

import { fieldAvailability, maskTrailerIrrelevantFields } from '../../client/src/values.js';
import type { FormValues } from '../../client/src/values.js';

function values(overrides: Partial<FormValues> = {}): FormValues {
  return {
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
    rahmenNummern: [],
    mitglied: false,
    ebike: false,
    carbonRahmen: false,
    akku: false,
    anhaenger: false,
    ...overrides,
  } as FormValues;
}

const bike = {
  typ: true,
  carbonRahmen: true,
  ebike: true,
  akku: false,
  art: true,
  schaltung: true,
  anzGaenge: true,
};

const trailer = {
  typ: false,
  carbonRahmen: false,
  ebike: false,
  akku: false,
  art: false,
  schaltung: false,
  anzGaenge: false,
};

describe('fieldAvailability', () => {
  it('enables every field for a bike without E-Bike', () => {
    expect(fieldAvailability(false, false)).toEqual(bike);
  });

  it('enables the Akku toggle once a Pedelec/E-Bike is set', () => {
    expect(fieldAvailability(false, true)).toEqual({ ...bike, akku: true });
  });

  it('disables all bike-only fields for a trailer', () => {
    expect(fieldAvailability(true, false)).toEqual(trailer);
    // a stale E-Bike checkmark must not re-enable the Akku toggle
    expect(fieldAvailability(true, true)).toEqual(trailer);
  });
});

describe('maskTrailerIrrelevantFields', () => {
  const filledBike = {
    vorname: 'Erika',
    marke: 'Velo',
    typ: 'Citybike',
    art: 'Damenrad',
    schaltung: 'Nabe',
    anzGaenge: '7',
    mitglied: true,
    ebike: true,
    carbonRahmen: true,
    akku: true,
    rahmenNummern: [{ rahmenNr: 'R-1', nrPos: 'Sattelrohr' }],
  };

  it('leaves every value untouched when the trailer toggle is off', () => {
    const v = values({ ...filledBike, anhaenger: false });
    expect(maskTrailerIrrelevantFields(v)).toEqual(v);
  });

  it('neutralizes all bike fields for a trailer, keeps owner and base data', () => {
    const v = values({ ...filledBike, anhaenger: true });
    expect(maskTrailerIrrelevantFields(v)).toEqual({
      ...v,
      typ: '',
      art: '',
      schaltung: '',
      anzGaenge: '',
      ebike: false,
      carbonRahmen: false,
      akku: false,
    });
  });

  it('does not mutate the passed snapshot — the DOM entries stay reversible', () => {
    const v = values({ ...filledBike, anhaenger: true });
    maskTrailerIrrelevantFields(v);
    expect(v.typ).toBe('Citybike');
    expect(v.art).toBe('Damenrad');
    expect(v.akku).toBe(true);
    expect(v.ebike).toBe(true);
  });
});
