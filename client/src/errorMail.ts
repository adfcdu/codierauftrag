/**
 * Fehlerbericht per E-Mail: the mailto: draft behind the footer link
 * „Fehler per E-Mail melden“. The draft carries the form input (text fields
 * and toggles) except Vorname, Nachname and Hausnummer, plus the app version
 * and the page URL. Nothing is sent automatically — the user still has to
 * press send in their mail client.
 */

import { CONFIG } from './configTypes.js';
import { filledRahmenNummern, rahmenNummerText } from './values.js';
import type { BikeEntry, FormValues } from './values.js';

export interface ErrorMailContext {
  /** recipient address, without the mailto: prefix */
  to: string;
  /** app version — same source as the footer line and the PDF footer */
  version: string;
  /** page URL the codierauftrag was filled in (origin + path, no fragment) */
  url: string;
}

/** Owner text fields in the draft, in form order. Vorname, Nachname and
 *  Hausnummer are deliberately absent: the report must not carry the
 *  person's identity. */
const OWNER_TEXT_ROWS: ReadonlyArray<readonly [keyof FormValues, string]> = [
  ['ort', 'Ort'],
  ['strasse', 'Straße'],
];

/** Bike text fields in the draft, in form order — repeated per bike entry. */
const BIKE_TEXT_ROWS: ReadonlyArray<readonly [keyof BikeEntry, string]> = [
  ['marke', 'Marke'],
  ['modell', 'Modell'],
  ['farbe', 'Farbe'],
  ['typ', 'Radtyp'],
  ['art', 'Rahmenform'],
  ['schaltung', 'Schaltung'],
  ['anzGaenge', 'Anzahl Gänge'],
];

/** Bike toggles in the draft, in form order — repeated per bike entry. */
const BIKE_TOGGLE_ROWS: ReadonlyArray<readonly [keyof BikeEntry, string]> = [
  ['ebike', 'Pedelec/E-Bike'],
  ['carbonRahmen', 'Carbon-Rahmen'],
  ['akku', 'Akku codieren'],
  ['anhaenger', 'Anhänger'],
];

/** Plain-text draft body (CRLF — mail clients expect it). */
export function buildErrorMailBody(values: FormValues, ctx: ErrorMailContext): string {
  const lines: string[] = [
    'Fehlerbericht zum Codierauftrag',
    '',
    'Bitte beschreiben Sie hier den Fehler:',
    '',
    '',
    '--- Eingaben im Formular (ohne Vor-/Nachname und Hausnummer) ---',
    '--- Löschen Sie gerne nicht relevante Zeilen ---',
  ];
  for (const [key, label] of OWNER_TEXT_ROWS) {
    const raw = values[key];
    const text = typeof raw === 'string' ? raw.trim() : '';
    lines.push(`${label}: ${text === '' ? '(leer)' : text}`);
  }
  lines.push(`ADFC-Mitglied: ${values.mitglied ? 'ja' : 'nein'}`);
  // One block per bike/trailer entry; with a single entry no header line —
  // the draft stays identical to the single-bike format.
  values.bikes.forEach((bike, bikeIndex) => {
    if (values.bikes.length > 1) {
      lines.push('', `--- Fahrrad/Anhänger ${bikeIndex + 1} ---`);
    }
    for (const [key, label] of BIKE_TEXT_ROWS) {
      const raw = bike[key];
      const text = typeof raw === 'string' ? raw.trim() : '';
      lines.push(`${label}: ${text === '' ? '(leer)' : text}`);
    }
    // Rahmennummer-Zeilen: eine Zeile je Eintrag mit Inhalt („R-12345
    // (Sattelrohr)“), bei mehreren Einträgen nummeriert; ganz leere Zeilen
    // entfallen. Ohne jeden Eintrag eine einzelne „(leer)“-Zeile.
    const rahmen = filledRahmenNummern(bike);
    if (rahmen.length === 0) {
      lines.push('Rahmennummer: (leer)');
    } else {
      rahmen.forEach((entry, i) => {
        const label = rahmen.length > 1 ? `Rahmennummer ${i + 1}` : 'Rahmennummer';
        lines.push(`${label}: ${rahmenNummerText(entry)}`);
      });
    }
    for (const [key, label] of BIKE_TOGGLE_ROWS) {
      lines.push(`${label}: ${bike[key] === true ? 'ja' : 'nein'}`);
    }
  });
  lines.push('', '--- Technische Angaben ---', `Version: ${ctx.version}`, `URL: ${ctx.url}`);
  return lines.join('\r\n');
}

/** mailto: URI with subject and pre-filled body. */
export function buildErrorMailto(values: FormValues, ctx: ErrorMailContext): string {
  const subject = `Fehlerbericht Codierauftrag V${ctx.version}`;
  const query =
    `subject=${encodeURIComponent(subject)}` +
    `&body=${encodeURIComponent(buildErrorMailBody(values, ctx))}`;
  return `mailto:${ctx.to}?${query}`;
}

/** mailto: href for the current form state. The page URL is reduced to
 *  origin + path: the fragment carries the QR prefill (name, house number),
 *  which the report must not contain. */
export function errorMailHref(doc: Document, values: FormValues): string {
  const loc = doc.location;
  return buildErrorMailto(values, {
    to: CONFIG.fehlerEmailAdresse,
    version: __APP_VERSION__,
    url: loc ? `${loc.origin}${loc.pathname}` : '',
  });
}

/** Keep the footer link in sync with the live form values. */
export function updateErrorMailLink(doc: Document, values: FormValues): void {
  const link = doc.getElementById('fehlerMail') as HTMLAnchorElement | null;
  if (link) link.href = errorMailHref(doc, values);
}
