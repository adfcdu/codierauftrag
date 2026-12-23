/**
 * QR URLs: all form data lives in the URL fragment (`#v=…`), which browsers
 * never transmit to the server. Older query-param URLs stay decodable.
 *
 * Multi-bike encoding: the owner fields and the FIRST bike keep the flat
 * parameter names (older app versions and older links keep working), every
 * additional bike gets the indexed prefix `b{i}_` (`b1_marke`,
 * `b1_rahmenNr`, …). Decoding maps any flat bike params to bikes[0] and each
 * detected `b{i}_` group to bikes[i], so legacy single-bike links decode to
 * a one-element bikes array.
 */

import { emptyBike, isTrailer, MAX_BIKES } from './values.js';
import type { BikeEntry, FormValues, RahmennummerEntry } from './values.js';

declare const __APP_VERSION__: string;

const OWNER_TEXT_FIELDS = ['vorname', 'nachname', 'ort', 'strasse', 'hausnr'] as const;

const BIKE_TEXT_FIELDS = [
  'marke',
  'modell',
  'farbe',
  'typ',
  'art',
  'schaltung',
  'anzGaenge',
] as const;

const BIKE_CHECKBOXES = ['ebike', 'carbonRahmen', 'akku', 'anhaenger'] as const;

/** Write one bike under the given param prefix ('' for the first bike). */
function writeBike(params: URLSearchParams, prefix: string, bike: BikeEntry): void {
  for (const id of BIKE_TEXT_FIELDS) {
    params.set(prefix + id, bike[id]);
  }
  // Rahmennummern als wiederholte Parameter-Paare (rahmenNr/nrPos je Zeile):
  // beide Werte pro Zeile werden immer geschrieben — auch leere —, damit
  // getAll beim Decodieren die Paare zeilenweise wieder zusammenführt und
  // die Zeilenstruktur (inkl. leerer Zeilen) den Reload überlebt.
  for (const entry of bike.rahmenNummern) {
    params.append(prefix + 'rahmenNr', entry.rahmenNr);
    params.append(prefix + 'nrPos', entry.nrPos);
  }
  for (const id of BIKE_CHECKBOXES) {
    if (bike[id]) params.set(prefix + id, '1'); // absent when unchecked
  }
}

/** Build the URL fragment `#v={version}&{field}={value}&…` for the given values. */
export function encodeFragment(values: Partial<FormValues>): string {
  const params = new URLSearchParams();
  params.set('v', __APP_VERSION__);
  for (const id of OWNER_TEXT_FIELDS) {
    const value = values[id];
    params.set(id, typeof value === 'string' ? value : '');
  }
  if (values.mitglied) params.set('mitglied', '1'); // absent when unchecked
  // The first bike always lands on the flat names (empty when no bikes are
  // given) — that keeps the encoding contract of older versions; additional
  // bikes are capped at MAX_BIKES and get the indexed prefix.
  const bikes = (values.bikes ?? []).slice(0, MAX_BIKES);
  writeBike(params, '', bikes[0] ?? emptyBike());
  for (let i = 1; i < bikes.length; i++) {
    writeBike(params, `b${i}_`, bikes[i]);
  }
  return '#' + params.toString();
}

/** Full reload URL: base URL (location origin + path) with the fragment. */
export function encodeUrl(baseUrl: string, values: Partial<FormValues>): string {
  return baseUrl + encodeFragment(values);
}

/**
 * Read one bike from the params under the given prefix. Returns null when
 * no param of this bike is present at all; otherwise a FULL BikeEntry
 * (missing values default to the empty bike) so applyPrefill can rebuild
 * sections without further merging.
 */
function readBike(params: URLSearchParams, prefix: string): BikeEntry | null {
  let any = false;
  const bike = emptyBike();
  for (const id of BIKE_TEXT_FIELDS) {
    const value = params.get(prefix + id);
    if (value !== null) {
      // Legacy: ältere QR-Links tragen den Anhänger als Radtyp-String — auf
      // den eigenen Toggle mappen, damit diese Links weiter funktionieren
      // (nur das flache Format ist legacy; indizierte Params sind neu).
      if (id === 'typ' && prefix === '' && isTrailer(value)) {
        bike.anhaenger = true;
      } else {
        bike[id] = value;
      }
      any = true;
    }
  }
  // Rahmennummern: wiederholte Parameter zeilenweise über getAll zippen.
  // Ältere Links mit genau einem rahmenNr/nrPos-Paar dekodieren so zu einer
  // einzelnen Zeile; fehlt ein Wert in einer Zeile, wird er zu ''.
  const nrs = params.getAll(prefix + 'rahmenNr');
  const positions = params.getAll(prefix + 'nrPos');
  if (nrs.length > 0 || positions.length > 0) {
    const count = Math.max(nrs.length, positions.length);
    const entries: RahmennummerEntry[] = Array.from({ length: count }, (_, i) => ({
      rahmenNr: nrs[i] ?? '',
      nrPos: positions[i] ?? '',
    }));
    bike.rahmenNummern = entries;
    any = true;
  }
  for (const id of BIKE_CHECKBOXES) {
    // presence alone means checked — whatever the value (`on`, empty, or `1`)
    if (params.has(prefix + id)) {
      bike[id] = true;
      any = true;
    }
  }
  return any ? bike : null;
}

function fromParams(params: URLSearchParams): Partial<FormValues> | null {
  const out: Partial<FormValues> & Record<string, unknown> = {};
  let any = false;
  for (const id of OWNER_TEXT_FIELDS) {
    const value = params.get(id);
    if (value !== null) {
      out[id] = value;
      any = true;
    }
  }
  if (params.has('mitglied')) {
    out['mitglied'] = true;
    any = true;
  }
  // Bikes: bike 0 from the flat params, bikes 1.. from the indexed `b{i}_`
  // groups. Gaps (a b2_ group without b1_) fill with empty bikes so the
  // array index always matches the param index; capped at MAX_BIKES.
  const bikes: BikeEntry[] = [];
  const bike0 = readBike(params, '');
  if (bike0) bikes.push(bike0);
  for (let i = 1; i < MAX_BIKES; i++) {
    const bike = readBike(params, `b${i}_`);
    if (bike) {
      while (bikes.length < i) bikes.push(emptyBike());
      bikes.push(bike);
    }
  }
  if (bikes.length > 0) {
    out['bikes'] = bikes;
    any = true;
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
 * pair — as older links carry — becomes one row. Bike data decodes into the
 * `bikes` array (flat params → bikes[0], `b{i}_` params → bikes[i]).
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
