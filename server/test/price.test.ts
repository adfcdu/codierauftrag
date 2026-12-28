/**
 * Preiszeile — das Codierverfahren in der Preisleiste (client/src/values.ts).
 * CONFIG kommt über den echten Konfigurationsweg (parseConfig →
 * buildPublicConfig), damit der Test auch den ETIKETTEN_ANZAHL-Hop zum Client
 * abdeckt. Bei mehreren Fahrrad/Anhänger-Einträgen zeigt die Formular-Zeile
 * die Gesamtsumme, der PDF-Gebührenrahmen je Seitenpaar die Gebühr des
 * eigenen Rads (computeBikePrice/pdfFeeLines je BikeEntry).
 */

import { describe, expect, it } from 'vitest';

import { setConfig } from '../../client/src/configTypes.js';
import type { AppConfig } from '../../client/src/configTypes.js';
import { genPdfEnabled } from '../../client/src/form/dom.js';
import {
  anyCarbonBlocked,
  carbonWarningText,
  computeBikePrice,
  computeTotalPrice,
  emptyBike,
  extraEtikettNoteText,
  extraEtikettPriceText,
  pdfFeeLines,
  priceLineText,
} from '../../client/src/values.js';
import type { BikeEntry, FormValues, StreetcodeState } from '../../client/src/values.js';
import { parseConfig } from '../src/config/parseConfig.js';
import { buildPublicConfig } from '../src/routes/config.js';
import { envFixture } from './helpers/fixtures.js';

const fixture = envFixture('kv-beispielstadt.env');

function useConfig(overrides: Record<string, string | undefined> = {}): AppConfig {
  const parsed = parseConfig({ ...fixture, ...overrides });
  if ('errors' in parsed) throw new Error('fixture invalid: ' + JSON.stringify(parsed.errors));
  const config = buildPublicConfig(parsed.config, '1.0.0-test');
  setConfig(config);
  return config;
}

function bike(overrides: Partial<BikeEntry> = {}): BikeEntry {
  return { ...emptyBike(), ...overrides };
}

/** Owner-Overrides (vorname…mitglied, bikes) landen am FormValues, alle
 *  übrigen (marke…anhaenger) am ersten BikeEntry — so bleiben die
 *  Single-Bike-Aufrufe lesbar. */
function values(overrides: Partial<FormValues> & Partial<BikeEntry> = {}): FormValues {
  const { vorname, nachname, ort, strasse, hausnr, mitglied, bikes, ...bikeRest } = overrides;
  return {
    vorname: vorname ?? '',
    nachname: nachname ?? '',
    ort: ort ?? '',
    strasse: strasse ?? '',
    hausnr: hausnr ?? '',
    mitglied: mitglied ?? false,
    bikes: bikes ?? [{ ...emptyBike(), ...bikeRest }],
  };
}

describe('priceLineText — the coding method named in the price bar', () => {
  it('names the Nadelmarkierung for an aluminium/steel frame (default)', () => {
    useConfig();
    expect(priceLineText(values())).toBe(
      'Codiergebühr: Fahrrad (Nadelmarkierung): 20,00 € (Nichtmitglied)',
    );
    expect(priceLineText(values({ mitglied: true }))).toBe(
      'Codiergebühr: Fahrrad (Nadelmarkierung): 5,00 € (Mitglied)',
    );
  });

  it('names the Sicherheitsetiketten for a carbon frame — never the Nadelmarkierung', () => {
    useConfig();
    expect(priceLineText(values({ carbonRahmen: true }))).toBe(
      'Codiergebühr: Fahrrad (2 Sicherheitsetiketten): 5,00 € (Nichtmitglied)',
    );
    expect(priceLineText(values({ carbonRahmen: true, mitglied: true }))).toBe(
      'Codiergebühr: Fahrrad (2 Sicherheitsetiketten): 2,50 € (Mitglied)',
    );
  });

  it('names the Sicherheitsetiketten for the Akku, the frame keeps its method', () => {
    useConfig();
    expect(priceLineText(values({ mitglied: true, akku: true }))).toBe(
      'Codiergebühr: Fahrrad (Nadelmarkierung) + Akku (2 Sicherheitsetiketten): 7,50 € (Mitglied)',
    );
    expect(priceLineText(values({ carbonRahmen: true, akku: true }))).toBe(
      'Codiergebühr: Fahrrad (2 Sicherheitsetiketten) + Akku (2 Sicherheitsetiketten): 10,00 € (Nichtmitglied)',
    );
  });

  it('names the Nadelmarkierung for a trailer', () => {
    useConfig();
    expect(priceLineText(values({ anhaenger: true }))).toBe(
      'Codiergebühr: Anhänger (Nadelmarkierung): 20,00 € (Nichtmitglied)',
    );
  });

  it('ignores a set Akku toggle for a trailer (the toggle is disabled there)', () => {
    useConfig();
    expect(priceLineText(values({ anhaenger: true, akku: true }))).toBe(
      'Codiergebühr: Anhänger (Nadelmarkierung): 20,00 € (Nichtmitglied)',
    );
    expect(extraEtikettNoteText(values({ anhaenger: true, akku: true }))).toBe('');
  });

  it('falls back to the Nadelmarkierung when ZEIGE_CARBONRAHMEN=false', () => {
    useConfig({ ZEIGE_CARBONRAHMEN: 'false' });
    expect(priceLineText(values({ carbonRahmen: true }))).toBe(
      'Codiergebühr: Fahrrad (Nadelmarkierung): 20,00 € (Nichtmitglied)',
    );
  });

  it('uses ETIKETTEN_ANZAHL for the label count in the price line', () => {
    useConfig({ ETIKETTEN_ANZAHL: '3' });
    expect(priceLineText(values({ carbonRahmen: true, mitglied: true }))).toBe(
      'Codiergebühr: Fahrrad (3 Sicherheitsetiketten): 2,50 € (Mitglied)',
    );
  });
});

describe('multi-bike orders — total in the form, per-bike fee in the PDF', () => {
  it('shows the total price line for several entries', () => {
    useConfig();
    // 20,00 (Fahrrad) + 5,00 (Carbon = Etikettengrundpreis) + 20,00 (Anhänger)
    const v = values({ bikes: [bike(), bike({ carbonRahmen: true }), bike({ anhaenger: true })] });
    expect(priceLineText(v)).toBe(
      'Codiergebühr gesamt: 45,00 € (3 Fahrräder/Anhänger, Nichtmitglied)',
    );
    expect(computeTotalPrice(v)).toBe(45);
  });

  it('sums the member prices across entries', () => {
    useConfig();
    // 5,00 + (5,00 + 2,50 Akku) = 12,50
    const v = values({ mitglied: true, bikes: [bike(), bike({ akku: true })] });
    expect(computeTotalPrice(v)).toBe(12.5);
    expect(priceLineText(v)).toBe(
      'Codiergebühr gesamt: 12,50 € (2 Fahrräder/Anhänger, Mitglied)',
    );
  });

  it('keeps the single-bike wording for exactly one entry', () => {
    useConfig();
    expect(priceLineText(values({ bikes: [bike({ carbonRahmen: true })] }))).toBe(
      'Codiergebühr: Fahrrad (2 Sicherheitsetiketten): 5,00 € (Nichtmitglied)',
    );
  });

  it('computes the PDF fee lines per bike, not per order', () => {
    const config = useConfig();
    const v = values({ bikes: [bike(), bike({ carbonRahmen: true })] });
    expect(pdfFeeLines(config, v.mitglied, v.bikes[0])).toEqual([
      'Gebühr: 20,00 € (Nichtmitglied)',
      'für Codierung von Fahrrad (Nadelmarkierung)',
    ]);
    expect(pdfFeeLines(config, v.mitglied, v.bikes[1])).toEqual([
      'Gebühr: 5,00 € (Nichtmitglied)',
      'für Codierung von Fahrrad (2 Sicherheitsetiketten)',
    ]);
  });

  it('warns about carbon only on the page pair of the carbon bike', () => {
    const config = useConfig();
    const v = values({ bikes: [bike(), bike({ carbonRahmen: true })] });
    expect(carbonWarningText(config, v.bikes[0])).toBe('');
    expect(carbonWarningText(config, v.bikes[1])).toBe(
      'Achtung Carbon-Rahmen:\nKeine Nadelmarkierung anbringen',
    );
  });

  it('shows the extra-label note when any entry uses Sicherheitsetiketten', () => {
    useConfig();
    const note = 'Jedes weitere Sicherheitsetikett: 2,50 €';
    expect(extraEtikettNoteText(values({ bikes: [bike(), bike({ akku: true })] }))).toBe(note);
    expect(extraEtikettNoteText(values({ bikes: [bike(), bike()] }))).toBe('');
  });
});

describe('pdfFeeLines — the PDF fee block mirrors the price bar (per bike)', () => {
  it('names the fee with the member status and the coding method', () => {
    const config = useConfig();
    expect(pdfFeeLines(config, false, bike())).toEqual([
      'Gebühr: 20,00 € (Nichtmitglied)',
      'für Codierung von Fahrrad (Nadelmarkierung)',
    ]);
    expect(pdfFeeLines(config, true, bike())).toEqual([
      'Gebühr: 5,00 € (Mitglied)',
      'für Codierung von Fahrrad (Nadelmarkierung)',
    ]);
  });

  it('names the Sicherheitsetiketten for a carbon frame', () => {
    const config = useConfig();
    expect(pdfFeeLines(config, false, bike({ carbonRahmen: true, akku: true }))).toEqual([
      'Gebühr: 10,00 € (Nichtmitglied)',
      'für Codierung von Fahrrad (2 Sicherheitsetiketten) + Akku (2 Sicherheitsetiketten)',
    ]);
  });

  it('keeps the frame method for the Akku and follows the member status', () => {
    const config = useConfig();
    expect(pdfFeeLines(config, true, bike({ akku: true }))).toEqual([
      'Gebühr: 7,50 € (Mitglied)',
      'für Codierung von Fahrrad (Nadelmarkierung) + Akku (2 Sicherheitsetiketten)',
    ]);
  });

  it('appends the VAT lines when ZEIGE_UMSATZSTEUER=true', () => {
    const config = useConfig({ ZEIGE_UMSATZSTEUER: 'true', UMSATZSTEUER_PROZENT: '7' });
    expect(pdfFeeLines(config, true, bike())).toEqual([
      'Gebühr: 5,00 € (Mitglied)',
      'für Codierung von Fahrrad (Nadelmarkierung)',
      'MwSt: 7,0%, Steuerbetrag: 0,33 €',
      'Nettobetrag: 4,67 €',
    ]);
  });

  it('drops the fee amount but keeps the coding method when PREISE_ANZEIGEN=false', () => {
    const config = useConfig({ PREISE_ANZEIGEN: 'false' });
    expect(pdfFeeLines(config, false, bike({ carbonRahmen: true }))).toEqual([
      'Codierung von Fahrrad (2 Sicherheitsetiketten)',
    ]);
  });
});

describe('carbonWarningText — the warning above the PDF fee block (per bike)', () => {
  it('warns against the Nadelmarkierung for a carbon frame', () => {
    const config = useConfig();
    expect(carbonWarningText(config, bike({ carbonRahmen: true }))).toBe(
      'Achtung Carbon-Rahmen:\nKeine Nadelmarkierung anbringen',
    );
  });

  it('stays empty for an aluminium/steel frame, the Akku and a trailer', () => {
    const config = useConfig();
    expect(carbonWarningText(config, bike())).toBe('');
    expect(carbonWarningText(config, bike({ akku: true }))).toBe('');
    expect(carbonWarningText(config, bike({ anhaenger: true, carbonRahmen: true }))).toBe('');
  });

  it('stays empty when ZEIGE_CARBONRAHMEN=false hides the carbon coding', () => {
    const config = useConfig({ ZEIGE_CARBONRAHMEN: 'false' });
    expect(carbonWarningText(config, bike({ carbonRahmen: true }))).toBe('');
  });
});

describe('extraEtikettPriceText — each extra label costs half the base price', () => {
  it('shows the price for the current member status only', () => {
    useConfig();
    expect(extraEtikettPriceText(false)).toBe('Jedes weitere Sicherheitsetikett: 2,50 €');
    expect(extraEtikettPriceText(true)).toBe('Jedes weitere Sicherheitsetikett: 1,25 €');
  });

  it('follows the configured Akku/Etiketten base price', () => {
    useConfig({ AUFPREIS_AKKU_NICHT_MITGLIED: '8', AUFPREIS_AKKU_MITGLIED: '4' });
    expect(extraEtikettPriceText(false)).toBe('Jedes weitere Sicherheitsetikett: 4,00 €');
    expect(extraEtikettPriceText(true)).toBe('Jedes weitere Sicherheitsetikett: 2,00 €');
  });
});

describe('extraEtikettNoteText — only shown when a Sicherheitsetikett is used', () => {
  it('stays empty for a plain aluminium/steel frame', () => {
    useConfig();
    expect(extraEtikettNoteText(values())).toBe('');
    expect(extraEtikettNoteText(values({ mitglied: true }))).toBe('');
    expect(extraEtikettNoteText(values({ anhaenger: true }))).toBe('');
  });

  it('appears for a carbon frame and for an Akku', () => {
    useConfig();
    const note = 'Jedes weitere Sicherheitsetikett: 2,50 €';
    expect(extraEtikettNoteText(values({ carbonRahmen: true }))).toBe(note);
    expect(extraEtikettNoteText(values({ akku: true }))).toBe(note);
    expect(extraEtikettNoteText(values({ carbonRahmen: true, akku: true }))).toBe(note);
  });

  it('follows the ADFC-Mitglied toggle', () => {
    useConfig();
    expect(extraEtikettNoteText(values({ carbonRahmen: true, mitglied: true }))).toBe(
      'Jedes weitere Sicherheitsetikett: 1,25 €',
    );
    expect(extraEtikettNoteText(values({ akku: true, mitglied: true }))).toBe(
      'Jedes weitere Sicherheitsetikett: 1,25 €',
    );
  });

  it('stays empty when ZEIGE_CARBONRAHMEN=false hides the carbon coding', () => {
    useConfig({ ZEIGE_CARBONRAHMEN: 'false' });
    expect(extraEtikettNoteText(values({ carbonRahmen: true }))).toBe('');
  });
});

describe('frame method text — follows CODIER_NADELMARKIERUNG / CODIER_GRAVURMARKIERUNG', () => {
  it('names the Gravurmarkierung when only it is offered', () => {
    useConfig({ CODIER_NADELMARKIERUNG: 'false', CODIER_GRAVURMARKIERUNG: 'true' });
    expect(priceLineText(values())).toBe(
      'Codiergebühr: Fahrrad (Gravurmarkierung): 20,00 € (Nichtmitglied)',
    );
    expect(priceLineText(values({ anhaenger: true }))).toBe(
      'Codiergebühr: Anhänger (Gravurmarkierung): 20,00 € (Nichtmitglied)',
    );
    // der Akku behält die Sicherheitsetiketten, der Rahmen seine Methode
    expect(priceLineText(values({ mitglied: true, akku: true }))).toBe(
      'Codiergebühr: Fahrrad (Gravurmarkierung) + Akku (2 Sicherheitsetiketten): 7,50 € (Mitglied)',
    );
  });

  it('names both methods when Nadel- and Gravurmarkierung are offered', () => {
    useConfig({ CODIER_GRAVURMARKIERUNG: 'true' });
    expect(priceLineText(values())).toBe(
      'Codiergebühr: Fahrrad (Nadel-/Gravurmarkierung): 20,00 € (Nichtmitglied)',
    );
  });

  it('the carbon warning names the configured frame method', () => {
    const config = useConfig({ CODIER_NADELMARKIERUNG: 'false', CODIER_GRAVURMARKIERUNG: 'true' });
    expect(carbonWarningText(config, bike({ carbonRahmen: true }))).toBe(
      'Achtung Carbon-Rahmen:\nKeine Gravurmarkierung anbringen',
    );
  });

  it('the PDF fee lines name the configured frame method', () => {
    const config = useConfig({ CODIER_NADELMARKIERUNG: 'false', CODIER_GRAVURMARKIERUNG: 'true' });
    expect(pdfFeeLines(config, false, bike())).toEqual([
      'Gebühr: 20,00 € (Nichtmitglied)',
      'für Codierung von Fahrrad (Gravurmarkierung)',
    ]);
  });
});

describe('CODIER_KLEBECODIERUNG=false — carbon blocked, Akku ignored', () => {
  it('shows the error instead of a price for a carbon frame', () => {
    useConfig({ CODIER_KLEBECODIERUNG: 'false' });
    expect(priceLineText(values({ carbonRahmen: true }))).toBe(
      'Carbon-Rahmen können leider nicht codiert werden',
    );
    const info = computeBikePrice(false, bike({ carbonRahmen: true }));
    expect(info.carbonBlocked).toBe(true);
    expect(info.price).toBe(0);
    expect(info.usesEtiketten).toBe(false);
  });

  it('blocks the whole order when any entry has a carbon frame', () => {
    useConfig({ CODIER_KLEBECODIERUNG: 'false' });
    const v = values({ bikes: [bike(), bike({ carbonRahmen: true })] });
    expect(anyCarbonBlocked(v)).toBe(true);
    expect(priceLineText(v)).toBe('Carbon-Rahmen können leider nicht codiert werden');
    // der blockierte Eintrag steuert keinen Preis zur Summe bei
    expect(computeTotalPrice(v)).toBe(20);
  });

  it('ignores a set Akku toggle (the checkbox is not rendered then)', () => {
    useConfig({ CODIER_KLEBECODIERUNG: 'false' });
    expect(priceLineText(values({ mitglied: true, akku: true }))).toBe(
      'Codiergebühr: Fahrrad (Nadelmarkierung): 5,00 € (Mitglied)',
    );
    expect(extraEtikettNoteText(values({ akku: true }))).toBe('');
    expect(extraEtikettNoteText(values({ carbonRahmen: true }))).toBe('');
  });

  it('prints no carbon warning and the blocked text in the PDF fee lines', () => {
    const config = useConfig({ CODIER_KLEBECODIERUNG: 'false' });
    expect(carbonWarningText(config, bike({ carbonRahmen: true }))).toBe('');
    expect(pdfFeeLines(config, false, bike({ carbonRahmen: true }))).toEqual([
      'Carbon-Rahmen können leider nicht codiert werden',
    ]);
  });

  it('does not block when ZEIGE_CARBONRAHMEN=false hides the field entirely', () => {
    useConfig({ CODIER_KLEBECODIERUNG: 'false', ZEIGE_CARBONRAHMEN: 'false' });
    expect(anyCarbonBlocked(values({ carbonRahmen: true }))).toBe(false);
    expect(priceLineText(values({ carbonRahmen: true }))).toBe(
      'Codiergebühr: Fahrrad (Nadelmarkierung): 20,00 € (Nichtmitglied)',
    );
  });

  it('does not block a trailer with a stale carbon toggle', () => {
    useConfig({ CODIER_KLEBECODIERUNG: 'false' });
    expect(anyCarbonBlocked(values({ anhaenger: true, carbonRahmen: true }))).toBe(false);
  });
});

describe('genPdf gate — a carbon frame without Klebecodierung blocks the order', () => {
  const validState: StreetcodeState = {
    inFlight: false,
    city: { name: 'Düsselburg', plateCode: 'DU', subCode: '00', ags: '05111000' },
    street: { name: 'Bergische Straße', code: '02135' },
  };
  const validOwner = {
    vorname: 'Jörg',
    nachname: 'Gross',
    ort: 'Düsselburg',
    strasse: 'Bergische Straße',
    hausnr: '91',
  };

  it('allows the order normally and with carbon when the Klebecodierung is offered', () => {
    useConfig();
    expect(genPdfEnabled(values(validOwner), validState)).toBe(true);
    expect(genPdfEnabled(values({ ...validOwner, carbonRahmen: true }), validState)).toBe(true);
  });

  it('blocks the order when a carbon frame is set without the Klebecodierung', () => {
    useConfig({ CODIER_KLEBECODIERUNG: 'false' });
    expect(genPdfEnabled(values(validOwner), validState)).toBe(true);
    expect(genPdfEnabled(values({ ...validOwner, carbonRahmen: true }), validState)).toBe(false);
    // der Akku allein blockiert nicht (sein Toggle ist dann nicht gerendert)
    expect(genPdfEnabled(values({ ...validOwner, akku: true }), validState)).toBe(true);
  });
});
