/**
 * Feld-Abhängigkeiten in den Abschnitten „Fahrrad/Anhänger“ (client/src/values.ts
 * → fieldAvailability, maskTrailerIrrelevantFields): bei aktiviertem
 * Anhänger-Toggle werden Radtyp, Rahmenform, Schaltung, Anzahl Gänge,
 * Carbon-Rahmen, Pedelec/E-Bike und Akku codieren ausgeblendet (die
 * Einträge bleiben im DOM erhalten) und ab readForm je Fahrrad-Eintrag
 * maskiert, sodass Preis, PDF, QR, EIN und Fehler-Mail sie nicht
 * verarbeiten; „Akku codieren“ setzt zusätzlich ein Pedelec/E-Bike voraus.
 * Reine Funktionen, kein CONFIG/DOM.
 */

import { describe, expect, it } from 'vitest';

import { emptyBike, fieldAvailability, maskTrailerIrrelevantFields } from '../../client/src/values.js';
import type { BikeEntry } from '../../client/src/values.js';

function bike(overrides: Partial<BikeEntry> = {}): BikeEntry {
  return { ...emptyBike(), ...overrides };
}

const bikeFields = {
  typ: true,
  carbonRahmen: true,
  ebike: true,
  akku: false,
  art: true,
  schaltung: true,
  anzGaenge: true,
};

const trailerFields = {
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
    expect(fieldAvailability(false, false)).toEqual(bikeFields);
  });

  it('enables the Akku toggle once a Pedelec/E-Bike is set', () => {
    expect(fieldAvailability(false, true)).toEqual({ ...bikeFields, akku: true });
  });

  it('disables all bike-only fields for a trailer', () => {
    expect(fieldAvailability(true, false)).toEqual(trailerFields);
    // a stale E-Bike checkmark must not re-enable the Akku toggle
    expect(fieldAvailability(true, true)).toEqual(trailerFields);
  });
});

describe('maskTrailerIrrelevantFields', () => {
  const filledBike = {
    marke: 'Velo',
    typ: 'Citybike',
    art: 'Damenrad',
    schaltung: 'Nabe',
    anzGaenge: '7',
    ebike: true,
    carbonRahmen: true,
    akku: true,
    rahmenNummern: [{ rahmenNr: 'R-1', nrPos: 'Sattelrohr' }],
  };

  it('leaves every value untouched when the trailer toggle is off', () => {
    const v = bike({ ...filledBike, anhaenger: false });
    expect(maskTrailerIrrelevantFields(v)).toEqual(v);
  });

  it('neutralizes all bike fields for a trailer, keeps brand and frame numbers', () => {
    const v = bike({ ...filledBike, anhaenger: true });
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
    const v = bike({ ...filledBike, anhaenger: true });
    maskTrailerIrrelevantFields(v);
    expect(v.typ).toBe('Citybike');
    expect(v.art).toBe('Damenrad');
    expect(v.akku).toBe(true);
    expect(v.ebike).toBe(true);
  });

  it('masks each bike entry independently (mixed bike + trailer order)', () => {
    const trailer = maskTrailerIrrelevantFields(bike({ ...filledBike, anhaenger: true }));
    const plain = maskTrailerIrrelevantFields(bike({ ...filledBike, anhaenger: false }));
    expect(trailer.typ).toBe('');
    expect(trailer.akku).toBe(false);
    expect(plain.typ).toBe('Citybike');
    expect(plain.akku).toBe(true);
  });
});
