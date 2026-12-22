/**
 * Feld-Abhängigkeiten im Abschnitt „Fahrrad/Anhänger“ (client/src/values.ts
 * → fieldAvailability): bei aktiviertem Anhänger-Toggle sind Radtyp,
 * Carbon-Rahmen, Pedelec/E-Bike und Akku codieren nicht nutzbar, Radart,
 * Schaltung und Anzahl Gänge werden gesperrt; „Akku codieren“ setzt
 * zusätzlich ein Pedelec/E-Bike voraus. Reine Funktion, kein CONFIG/DOM.
 */

import { describe, expect, it } from 'vitest';

import { fieldAvailability } from '../../client/src/values.js';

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
