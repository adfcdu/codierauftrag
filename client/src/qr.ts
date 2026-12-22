/**
 * QR URLs: all form data lives in the URL fragment (`#v=…`), which browsers
 * never transmit to the server. Older query-param URLs stay decodable.
 */

import { isTrailer } from './values.js';
import type { FormValues, RahmennummerEntry } from './values.js';

declare const __APP_VERSION__: string;

const TEXT_FIELDS = [
  'vorname',
  'nachname',
  'ort',
  'strasse',
  'hausnr',
  'marke',
  'modell',
  'farbe',
  'typ',
  'art',
  'schaltung',
  'anzGaenge',
] as const;

const CHECKBOXES = ['mitglied', 'ebike', 'carbonRahmen', 'akku', 'anhaenger'] as const;

/** Build the URL fragment `#v={version}&{field}={value}&…` for the given values. */
export function encodeFragment(values: Partial<FormValues>): string {
  const params = new URLSearchParams();
  params.set('v', __APP_VERSION__);
  for (const id of TEXT_FIELDS) {
    const value = values[id];
    params.set(id, typeof value === 'string' ? value : '');
  }
  // Rahmennummern als wiederholte Parameter-Paare (rahmenNr/nrPos je Zeile):
  // beide Werte pro Zeile werden immer geschrieben — auch leere —, damit
  // getAll beim Decodieren die Paare zeilenweise wieder zusammenführt und
  // die Zeilenstruktur (inkl. leerer Zeilen) den Reload überlebt.
  for (const entry of values.rahmenNummern ?? []) {
    params.append('rahmenNr', entry.rahmenNr);
    params.append('nrPos', entry.nrPos);
  }
  for (const id of CHECKBOXES) {
    if (values[id]) params.set(id, '1'); // absent when unchecked
  }
  return '#' + params.toString();
}

/** Full reload URL: base URL (location origin + path) with the fragment. */
export function encodeUrl(baseUrl: string, values: Partial<FormValues>): string {
  return baseUrl + encodeFragment(values);
}

function fromParams(params: URLSearchParams): Partial<FormValues> | null {
  const out: Partial<FormValues> & Record<string, unknown> = {};
  let any = false;
  for (const id of TEXT_FIELDS) {
    const value = params.get(id);
    if (value !== null) {
      // Legacy: ältere QR-Links tragen den Anhänger als Radtyp-String — auf
      // den eigenen Toggle mappen, damit diese Links weiter funktionieren.
      if (id === 'typ' && isTrailer(value)) {
        out['anhaenger'] = true;
      } else {
        out[id] = value;
      }
      any = true;
    }
  }
  // Rahmennummern: wiederholte Parameter zeilenweise über getAll zippen.
  // Ältere Links mit genau einem rahmenNr/nrPos-Paar dekodieren so zu einer
  // einzelnen Zeile; fehlt ein Wert in einer Zeile, wird er zu ''.
  const nrs = params.getAll('rahmenNr');
  const positions = params.getAll('nrPos');
  if (nrs.length > 0 || positions.length > 0) {
    const count = Math.max(nrs.length, positions.length);
    const entries: RahmennummerEntry[] = Array.from({ length: count }, (_, i) => ({
      rahmenNr: nrs[i] ?? '',
      nrPos: positions[i] ?? '',
    }));
    out['rahmenNummern'] = entries;
    any = true;
  }
  for (const id of CHECKBOXES) {
    // presence alone means checked — whatever the value (`on`, empty, or `1`)
    if (params.has(id)) {
      out[id] = true;
      any = true;
    }
  }
  return any ? (out as Partial<FormValues>) : null;
}

/**
 * Decode the current location: fragment format if the hash carries a `v=` marker,
 * else the older query-param format (`+` → space, checkboxes by presence; raw
 * non-percent-encoded umlauts tolerated). Unknown params (e.g. fields of older
 * app versions) are ignored; a legacy `typ=Anhänger` maps to the anhaenger
 * toggle so older links keep working with the independent toggle. Frame numbers
 * decode from repeated `rahmenNr`/`nrPos` params (one pair per row); a single
 * pair — as older links carry — becomes one row.
 * Returns null when the location carries no form data.
 */
export function decodeLocation(loc: Pick<Location, 'hash' | 'search'>): Partial<FormValues> | null {
  const hash = loc.hash ?? '';
  if (hash.startsWith('#') && /(^|&)v=/.test(hash.slice(1))) {
    return fromParams(new URLSearchParams(hash.slice(1)));
  }
  const search = loc.search ?? '';
  if (search !== '' && search !== '?') {
    return fromParams(new URLSearchParams(search));
  }
  return null;
}
