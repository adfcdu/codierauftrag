/**
 * Field reading/normalization, validation with the exact German user-facing
 * messages, price calculation, and the streetcode state shape.
 */

import { CONFIG } from './configTypes.js';
import type { AppConfig } from './configTypes.js';
import { codeCharsConform, initialProblem, isEinValid } from './ein.js';
import { firstUnprintableCodePoint } from './generated/fontCoverage.js';

/**
 * NFC-Normalisierung aller Freitext-Eingaben an genau einer Stelle (beim
 * Lesen): Formular-Snapshot, QR-Reload, EIN und PDF verarbeiten so
 * dieselben Codepoints — z. B. wird „A“ + U+0308 zu „Ä“ (U+00C4).
 */
function nfc(text: string): string {
  return text.normalize('NFC');
}

/**
 * German validation message when `text` contains a codepoint the app cannot
 * print (generated/fontCoverage.ts is the single source of truth) — false
 * otherwise. `label` is the German field label as shown in the form.
 */
export function unprintableMessage(label: string, text: string): string | false {
  const cp = firstUnprintableCodePoint(text);
  if (cp === null) return false;
  return `Das Feld „${label}“ enthält ein nicht druckbares Zeichen: „${String.fromCodePoint(cp)}“`;
}

/** One frame-number row: the number itself plus where it is attached. */
export interface RahmennummerEntry {
  rahmenNr: string;
  nrPos: string;
}

/**
 * Upper bound of frame-number rows per bike/trailer entry (page.ts enforces
 * it on the + button, applyPrefill caps prefilled rows, the PDF prints at
 * most this many). Five rows still fit the fixed PDF geometry above the
 * legal text: in the worst case (every entry on its own line) the box ends
 * at 174.0 mm, just below the 175 mm legalShift threshold.
 */
export const MAX_RAHMENNUMMERN = 5;

/** One bike/trailer entry of the order — the form holds 1..MAX_BIKES of
 *  these, each with its own „Fahrrad/Anhänger“ section (form/page.ts). */
export interface BikeEntry {
  marke: string;
  modell: string;
  farbe: string;
  typ: string;
  art: string;
  schaltung: string;
  anzGaenge: string;
  /** Rahmennummer-Zeilen in Formularreihenfolge — dynamisch erweiterbar
   *  (form/page.ts), immer mindestens eine Zeile. */
  rahmenNummern: RahmennummerEntry[];
  ebike: boolean;
  carbonRahmen: boolean;
  akku: boolean;
  /** Anhänger-Toggle — eigene Quelle für den Anhänger-Pfad, unabhängig vom Radtyp */
  anhaenger: boolean;
}

/** Upper bound of bike/trailer entries per order (page.ts enforces it on the
 *  + button, applyPrefill caps prefilled sections, the QR codec caps encode
 *  and decode). The PDF has no geometry limit — every entry gets its own
 *  page pair; the form length is the limiting factor. */
export const MAX_BIKES = 3;

/** A fresh entry with one empty frame-number row. */
export function emptyBike(): BikeEntry {
  return {
    marke: '',
    modell: '',
    farbe: '',
    typ: '',
    art: '',
    schaltung: '',
    anzGaenge: '',
    rahmenNummern: [{ rahmenNr: '', nrPos: '' }],
    ebike: false,
    carbonRahmen: false,
    akku: false,
    anhaenger: false,
  };
}

export interface FormValues {
  vorname: string;
  nachname: string;
  ort: string;
  strasse: string;
  hausnr: string;
  mitglied: boolean;
  /** Fahrrad/Anhänger-Einträge in Formularreihenfolge — immer mindestens
   *  einer (readForm guarantees it, applyPrefill caps at MAX_BIKES). */
  bikes: BikeEntry[];
}

/** Owner text fields — read by element ID (static, unique in the document). */
export const OWNER_TEXT_FIELD_IDS = ['vorname', 'nachname', 'ort', 'strasse', 'hausnr'] as const;

/** Bike text fields — read via data-field inside each .bike-section. */
export const BIKE_TEXT_FIELDS = [
  'marke',
  'modell',
  'farbe',
  'typ',
  'art',
  'schaltung',
  'anzGaenge',
] as const;

/** Bike checkboxes — read via data-field inside each .bike-section. */
export const BIKE_CHECKBOXES = ['ebike', 'carbonRahmen', 'akku', 'anhaenger'] as const;

/** Streetcode resolution state — drives validation, EIN, gating. */
export interface StreetcodeState {
  city?: { name: string; plateCode: string; subCode: string; ags: string };
  street?: { name: string; code: string };
  cityCandidates?: { name: string; plz: string; kz: string; ags: string }[];
  streetCandidates?: string[];
  /** settled error for the Ort resolution: 'not_found' | 'http' (502/429) */
  cityError?: 'not_found' | 'http';
  /** settled error for the Straße resolution (502/429 → quirk: street shows the no-codes text) */
  streetError?: 'not_found' | 'http';
  inFlight: boolean;
  /** raw user inputs at settle time — the ort/strasse fields are set to the
   *  canonical names afterwards, so the „geändert von“ info compares these */
  originalOrt?: string;
  originalStrasse?: string;
}

export function emptyState(): StreetcodeState {
  return { inFlight: false };
}

/**
 * The frame-number rows of ONE bike section in DOM order. The rows are
 * dynamic (form/page.ts → BikeSections.rahmennummernOf): each
 * `.rahmennummer-row` wrapper carries one input per data-field, so reading
 * works regardless of row count. `scope` is the section element (or the
 * document for a single-section form). Rows soft-removed via „−“ are
 * detached from the section (form/page.ts parks them on a restore stack),
 * so they are neither read nor counted anywhere until „+“ restores them.
 */
export function readRahmenNummern(scope: ParentNode): RahmennummerEntry[] {
  return Array.from(scope.querySelectorAll<HTMLElement>('.rahmennummer-row')).map((row) => ({
    rahmenNr: nfc(row.querySelector<HTMLInputElement>('[data-field="rahmenNr"]')?.value ?? ''),
    nrPos: nfc(row.querySelector<HTMLInputElement>('[data-field="nrPos"]')?.value ?? ''),
  }));
}

/** One bike section → BikeEntry (unmasked; readForm applies the trailer
 *  mask afterwards). */
function readBikeSection(section: HTMLElement): BikeEntry {
  const bike = emptyBike();
  for (const field of BIKE_TEXT_FIELDS) {
    bike[field] = nfc(
      section.querySelector<HTMLInputElement>(`[data-field="${field}"]`)?.value ?? '',
    );
  }
  for (const field of BIKE_CHECKBOXES) {
    bike[field] =
      section.querySelector<HTMLInputElement>(`[data-field="${field}"]`)?.checked ?? false;
  }
  bike.rahmenNummern = readRahmenNummern(section);
  return bike;
}

export function readForm(doc: Document): FormValues {
  const values = {} as FormValues;
  for (const id of OWNER_TEXT_FIELD_IDS) {
    values[id] = nfc((doc.getElementById(id) as HTMLInputElement | null)?.value ?? '');
  }
  values.mitglied = (doc.getElementById('mitglied') as HTMLInputElement | null)?.checked ?? false;
  const sections = Array.from(doc.querySelectorAll<HTMLElement>('.bike-section'));
  // Weich entfernte Abschnitte/Zeilen (form/page.ts) sind aus dem Dokument
  // ausgeklinkt und werden hier nicht gelesen: sie zählen ab dem Entfernen
  // nirgends mehr mit (Preis, PDF, QR, EIN, Fehler-Mail), bis „+“ sie mit
  // allen Eingaben zurückholt. Wie beim Anhänger-Toggle bleibt das
  // versehentliche Entfernen so reversibel.
  // Anhänger aktiv: die Fahrrad-Felder sind im Formular nur ausgeblendet —
  // ihre Einträge bleiben im DOM erhalten (ein versehentlich aktivierter
  // Toggle bleibt durch erneutes Klicken umkehrbar), ab diesem Snapshot
  // werden sie aber nicht mehr verarbeitet (Preis, PDF, QR, EIN, Fehler-Mail).
  values.bikes =
    sections.length > 0
      ? sections.map((section) => maskTrailerIrrelevantFields(readBikeSection(section)))
      : [emptyBike()];
  return values;
}

/**
 * Snapshot of ONE bike with the fields a trailer does not have neutralized.
 * The form only HIDES those fields while the Anhänger toggle is active — the
 * DOM keeps the entries so an accidental toggle stays reversible — but no
 * consumer may process them: price, PDF, QR, EIN box and the error mail all
 * read through readForm, which applies this mask per bike.
 * computeBikePrice and carbonWarningText keep their own !anhaenger guards as
 * defense in depth for hand-built snapshots (tests) that bypass readForm.
 */
export function maskTrailerIrrelevantFields(bike: BikeEntry): BikeEntry {
  if (!bike.anhaenger) return bike;
  return {
    ...bike,
    typ: '',
    art: '',
    schaltung: '',
    anzGaenge: '',
    ebike: false,
    carbonRahmen: false,
    akku: false,
  };
}

export function hasAnyInput(values: FormValues): boolean {
  return Boolean(
    values.vorname || values.nachname || values.ort || values.strasse || values.hausnr,
  );
}

/**
 * One frame-number entry as printed on the PDF and listed in the error
 * mail: „R-12345 (Sattelrohr)“. A position without a number prints just the
 * position (no leading „ (“).
 */
export function rahmenNummerText(entry: RahmennummerEntry): string {
  if (entry.rahmenNr && entry.nrPos) return `${entry.rahmenNr} (${entry.nrPos})`;
  return entry.rahmenNr || entry.nrPos;
}

/** Entries with any content — completely empty rows are neither printed on
 *  the PDF nor listed in the error mail. */
export function filledRahmenNummern(bike: {
  rahmenNummern: RahmennummerEntry[];
}): RahmennummerEntry[] {
  return bike.rahmenNummern.filter(
    (entry) => entry.rahmenNr.trim() !== '' || entry.nrPos.trim() !== '',
  );
}

/**
 * Validation per field — the exact German user-facing messages.
 * Returns false for "no message". `geändert von …` rows are informational.
 */
export function validateField(
  id: 'vorname' | 'nachname' | 'ort' | 'strasse' | 'hausnr',
  values: FormValues,
  state: StreetcodeState,
): string | false {
  if (
    !values.vorname &&
    !values.nachname &&
    !values.ort &&
    !values.strasse &&
    !values.hausnr
  ) {
    return false; // blank-form rule: nothing entered at all → no messages
  }

  switch (id) {
    case 'vorname': {
      if (!values.vorname) return 'Vorname muss angegeben werden';
      const problem = initialProblem(values.vorname[0]);
      if (problem === 'not-letter') return 'Vorname muss mit einem Buchstaben beginnen';
      if (problem === 'not-device') {
        return 'Der erste Buchstabe des Vornamens muss am Codiergerät eingegeben werden können (z. B. A–Z, Ä, Ö, Ü, ß).';
      }
      return unprintableMessage('Vorname', values.vorname);
    }
    case 'nachname': {
      if (!values.nachname) return 'Nachname muss angegeben werden';
      const problem = initialProblem(values.nachname[0]);
      if (problem === 'not-letter') return 'Nachname muss mit einem Buchstaben beginnen';
      if (problem === 'not-device') {
        return 'Der erste Buchstabe des Nachnamens muss am Codiergerät eingegeben werden können (z. B. A–Z, Ä, Ö, Ü, ß).';
      }
      return unprintableMessage('Nachname', values.nachname);
    }
    case 'ort':
      if (!values.ort) return 'Ort muss angegeben werden';
      {
        const msg = unprintableMessage('Ort', values.ort);
        if (msg) return msg;
      }
      if (state.cityCandidates) {
        return 'Eingabe war nicht eindeutig, bitte den Ort aus der Liste auswählen oder neuen Wert eingeben';
      }
      if (state.cityError === 'http') {
        return 'Der ADFC-Server ist derzeit nicht erreichbar, bitte später erneut versuchen.';
      }
      if (state.cityError === 'not_found') return 'Zu diesem Ort sind leider keine Codes bekannt.';
      if (state.city && !codeCharsConform(state.city.plateCode, state.city.subCode)) {
        return 'Die Codes für diesen Ort enthalten Zeichen, die am Codiergerät nicht eingegeben werden können. Bitte wähle einen anderen Ort.';
      }
      if (state.city && state.city.name !== (state.originalOrt ?? values.ort)) {
        return `geändert von „${state.originalOrt ?? values.ort}“`; // no error, just info!
      }
      return false;
    case 'strasse':
      if (!values.strasse) return 'Straße muss angegeben werden';
      {
        const msg = unprintableMessage('Straße', values.strasse);
        if (msg) return msg;
      }
      if (state.streetError === 'http') {
        // Quirk: on 502 the street field shows the no-codes text while ort
        // shows the unreachable text.
        return 'Zu dieser Straße sind leider keine Codes bekannt.';
      }
      if (!state.city) return '(nicht validiert, da Ort unklar)';
      if (state.streetCandidates) {
        return 'Eingabe war nicht eindeutig, bitte die Straße aus der Liste auswählen oder neuen Wert eingeben';
      }
      if (state.streetError === 'not_found') return 'Zu dieser Straße sind leider keine Codes bekannt.';
      if (!state.street) return 'Zu dieser Straße sind leider keine Codes bekannt.';
      if (!codeCharsConform(state.street.code)) {
        return 'Der Code für diese Straße enthält Zeichen, die am Codiergerät nicht eingegeben werden können. Bitte wähle eine andere Straße.';
      }
      if (state.street.name !== (state.originalStrasse ?? values.strasse)) {
        return `geändert von „${state.originalStrasse ?? values.strasse}“`; // no error, just info!
      }
      return false;
    case 'hausnr':
      if (!values.hausnr) {
        return values.hausnr === '0' ? 'Hausnummer darf nicht 0 sein' : 'Hausnummer muss angegeben werden';
      }
      if (values.hausnr === '0') return 'Hausnummer darf nicht 0 sein';
      if (!/^\d/.test(values.hausnr)) return 'Hausnummer muss mit einer Ziffer beginnen';
      return unprintableMessage('Hausnummer', values.hausnr);
  }
}

export function isInfoMessage(msg: string | false): boolean {
  return typeof msg === 'string' && msg.startsWith('geändert von ');
}

/** True if any of the five key fields carries a non-informational message. */
export function anyValidationErrors(values: FormValues, state: StreetcodeState): boolean {
  const ids: Array<'vorname' | 'nachname' | 'ort' | 'strasse' | 'hausnr'> = [
    'vorname',
    'nachname',
    'ort',
    'strasse',
    'hausnr',
  ];
  for (const id of ids) {
    const msg = validateField(id, values, state);
    if (msg !== false && !isInfoMessage(msg)) return true;
  }
  return false;
}

/**
 * True iff any freetext of the snapshot — owner fields, bike fields, frame
 * numbers — contains a codepoint the app cannot print. The genPdf gate uses
 * this so an unprintable order never reaches the PDF; the per-field messages
 * come from validateField (owner) and the resolve.ts bike-field loop. The
 * snapshot is already trailer-masked by readForm, so hidden trailer fields
 * do not count.
 */
export function anyUnprintable(values: FormValues): boolean {
  const texts = [values.vorname, values.nachname, values.ort, values.strasse, values.hausnr];
  for (const bike of values.bikes) {
    for (const field of BIKE_TEXT_FIELDS) texts.push(bike[field]);
    for (const entry of bike.rahmenNummern) texts.push(entry.rahmenNr, entry.nrPos);
  }
  return texts.some((text) => firstUnprintableCodePoint(text) !== null);
}

/**
 * True when a code may be shown and an order generated: the EIN itself is
 * valid (incl. transliteratable, device-inputtable initials) AND no freetext
 * of the snapshot contains an unprintable codepoint. Product decision
 * 2026-12-30: with unprintable characters or non-transliteratable initials
 * NEITHER a coding order NOR a code may be produced — the EIN box hides
 * (dom.ts updateEinBox) and the genPdf gate stays closed. Trailer-masked
 * fields do not count (the snapshot is already masked by readForm).
 */
export function isCodeGenerateable(values: FormValues, state: StreetcodeState): boolean {
  return isEinValid(values, state) && !anyUnprintable(values);
}

/**
 * QR-Reload-Prefill bereinigen (Nutzer-Entscheid 2026-12-30): NFC-
 * normalisieren und Werte mit nicht druckbaren Zeichen still verwerfen —
 * betroffene Felder bleiben leer, ohne Hinweis auf den Grund (die neue
 * Coverage-Validierung würde sie ohnehin ablehnen; alte QR-Links dürfen
 * nichts Undruckbares ins Formular bringen). Boolesche Toggle-Werte
 * bleiben unverändert, verworfene Textfelder werden zu ''.
 */
export function sanitizePrefill(values: Partial<FormValues>): Partial<FormValues> {
  const clean = (text: string): string => {
    const normalized = text.normalize('NFC');
    return firstUnprintableCodePoint(normalized) === null ? normalized : '';
  };
  const out: Partial<FormValues> = { ...values };
  for (const id of OWNER_TEXT_FIELD_IDS) {
    const value = values[id];
    if (typeof value === 'string') out[id] = clean(value);
  }
  if (values.bikes) {
    out.bikes = values.bikes.map((bike) => {
      const sanitized = { ...bike };
      for (const field of BIKE_TEXT_FIELDS) sanitized[field] = clean(bike[field]);
      sanitized.rahmenNummern = bike.rahmenNummern.map((entry) => ({
        rahmenNr: clean(entry.rahmenNr),
        nrPos: clean(entry.nrPos),
      }));
      return sanitized;
    });
  }
  return out;
}

// ── Price (computed live on every relevant change) ──

/** Legacy: „Anhänger“ als Radtyp-String — nur zum Decodieren älterer QR-Links
 *  (qr.ts). Die Anhänger-Erkennung läuft über `values.anhaenger`. */
export function isTrailer(typ: string): boolean {
  return typ.trim().toLowerCase() === 'anhänger';
}

/**
 * Which fields of the Fahrrad/Anhänger section apply: a trailer (anhaenger
 * toggle) has neither a Radtyp, a Pedelec drive, a carbon frame nor an Akku —
 * and neither a Rahmenform, a Schaltung nor Gänge. While the toggle is active the
 * form hides those fields without clearing them (dom.ts → syncBikeFields;
 * entries stay in the DOM so an accidental toggle stays reversible) and
 * readForm masks them out of every snapshot (maskTrailerIrrelevantFields) —
 * price, PDF, QR, EIN and the error mail never process them. „Akku codieren“
 * additionally requires a Pedelec/E-Bike: without one it stays visible but
 * is disabled and cleared.
 */
export function fieldAvailability(
  anhaenger: boolean,
  ebike: boolean,
): {
  typ: boolean;
  carbonRahmen: boolean;
  ebike: boolean;
  akku: boolean;
  art: boolean;
  schaltung: boolean;
  anzGaenge: boolean;
} {
  return {
    typ: !anhaenger,
    carbonRahmen: !anhaenger,
    ebike: !anhaenger,
    akku: !anhaenger && ebike,
    art: !anhaenger,
    schaltung: !anhaenger,
    anzGaenge: !anhaenger,
  };
}

const priceFormatter = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const vatPercentFormatter = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Fees always render with exactly 2 fraction digits (5 → "5,00"). */
export function formatPrice(value: number): string {
  return priceFormatter.format(value);
}

/** VAT percent with 1 fraction digit min+max (7 → "7,0"). */
export function formatVatPercent(value: number): string {
  return vatPercentFormatter.format(value);
}

/**
 * Base price of a Sicherheitsetiketten coding. The ADFC lists it at the same
 * amount as the Akku surcharge, so the config keeps one pair of keys for both.
 */
function etikettPreis(member: boolean): number {
  return member ? CONFIG.aufpreisAkkuMitglied : CONFIG.aufpreisAkkuNichtMitglied;
}

/** „2 Sicherheitsetiketten“ — ETIKETTEN_ANZAHL, the count the base price covers. */
export function etikettenText(): string {
  return `${CONFIG.etikettenAnzahl} Sicherheitsetiketten`;
}

/** „Jedes weitere Sicherheitsetikett: 2,50 €“ — each extra label costs half
 *  of the sticker base price, for the member status of the form. */
export function extraEtikettPriceText(member: boolean): string {
  return `Jedes weitere Sicherheitsetikett: ${formatPrice(etikettPreis(member) / 2)} €`;
}

/** The extra-label note, or '' when no Sicherheitsetikett is used at all
 *  (plain aluminium/steel frames without Akku in every entry). */
export function extraEtikettNoteText(values: FormValues): string {
  const usesEtiketten = values.bikes.some(
    (bike) => computeBikePrice(values.mitglied, bike).usesEtiketten,
  );
  return usesEtiketten ? extraEtikettPriceText(values.mitglied) : '';
}

export interface PriceInfo {
  /** Price-bar and PDF fee description naming the coding method per item */
  methodDescr: string;
  price: number;
  member: boolean;
  /** true iff a Sicherheitsetikett coding is part of this price */
  usesEtiketten: boolean;
  /** true iff this entry has a carbon frame while the Klebecodierung is not
   *  offered — no price is computed and the order is blocked (genPdf gate,
   *  error message at the Carbon-Rahmen toggle). */
  carbonBlocked: boolean;
}

/**
 * The displayed name of the frame marking method for aluminium/steel frames —
 * follows CODIER_NADELMARKIERUNG / CODIER_GRAVURMARKIERUNG. Both active →
 * „Nadel-/Gravurmarkierung“; the startup guard rejects neither being active.
 */
export function frameMethodText(config: AppConfig): string {
  if (config.codierNadelmarkierung && config.codierGravurmarkierung) {
    return 'Nadel-/Gravurmarkierung';
  }
  return config.codierGravurmarkierung ? 'Gravurmarkierung' : 'Nadelmarkierung';
}

/** Error shown instead of a price/order when a carbon frame is selected
 *  while the Klebecodierung is not offered (CODIER_KLEBECODIERUNG=false). */
export const CARBON_BLOCKED_TEXT = 'Carbon-Rahmen können leider nicht codiert werden';

/**
 * Price of ONE bike/trailer entry. Carbon frame coding = a label instead of
 * the marked frame: the label costs the sticker base price as the bike
 * base charge — not a surcharge on top of the regular bike fee. The Akku
 * surcharge still applies. Carbon and Akku coding require the Klebecodierung
 * (CODIER_KLEBECODIERUNG): without it a set carbon toggle BLOCKS the entry
 * (carbonBlocked, no price) instead of being priced, and a set Akku toggle
 * is ignored. Suppressed entirely when the Carbon-Rahmen toggle is disabled
 * (ZEIGE_CARBONRAHMEN=false) and for a trailer — readForm masks the value,
 * these guards additionally cover hand-built snapshots (tests) that bypass
 * readForm.
 */
export function computeBikePrice(member: boolean, bike: BikeEntry): PriceInfo {
  const trailer = bike.anhaenger;
  const descr = trailer ? 'Anhänger' : 'Fahrrad';
  const carbon =
    CONFIG.zeigeCarbonRahmen && CONFIG.codierKlebecodierung && bike.carbonRahmen && !trailer;
  const carbonBlocked =
    CONFIG.zeigeCarbonRahmen && !CONFIG.codierKlebecodierung && bike.carbonRahmen && !trailer;
  // A trailer has no Akku either — readForm masks the toggle for a trailer
  // (form/dom.ts → syncBikeFields hides it); the Klebecodierung guard keeps
  // hand-built snapshots out of the price as well (without the Klebecodierung
  // the „Akku codieren“ checkbox is not even rendered, page.ts).
  const akku = bike.akku && !trailer && CONFIG.codierKlebecodierung;
  const base = trailer
    ? member
      ? CONFIG.preisAnhaengerMitglied
      : CONFIG.preisAnhaengerNichtMitglied
    : carbonBlocked
      ? 0
      : carbon
        ? etikettPreis(member)
        : member
          ? CONFIG.preisMitglied
          : CONFIG.preisNichtMitglied;
  const aufpreis = etikettPreis(member);
  const price = base + (akku ? aufpreis : 0);
  // The price bar and the PDF fee block name the method: aluminium/steel
  // frames get the configured frame marking, carbon frames and Akkus only
  // ever get Sicherheitsetiketten (Klebecodierung).
  let methodDescr = `${descr} (${carbon ? etikettenText() : carbonBlocked ? 'Carbon-Rahmen' : frameMethodText(CONFIG)})`;
  if (akku) methodDescr += ` + Akku (${etikettenText()})`;
  return { methodDescr, price, member, usesEtiketten: carbon || akku, carbonBlocked };
}

/** True iff any entry has a carbon frame while the Klebecodierung is not
 *  offered — such an order cannot be placed (no price, PDF gate closed,
 *  error message at the Carbon-Rahmen toggle). */
export function anyCarbonBlocked(values: FormValues): boolean {
  return values.bikes.some((bike) => computeBikePrice(values.mitglied, bike).carbonBlocked);
}

/** Total over all entries — what the form price bar shows for multi-bike
 *  orders. */
export function computeTotalPrice(values: FormValues): number {
  return values.bikes.reduce((sum, bike) => sum + computeBikePrice(values.mitglied, bike).price, 0);
}

export function priceLineText(values: FormValues): string {
  // A carbon frame without the Klebecodierung cannot be ordered at all —
  // the price bar shows the error instead of any price.
  if (anyCarbonBlocked(values)) return CARBON_BLOCKED_TEXT;
  if (values.bikes.length <= 1) {
    const { methodDescr, price, member } = computeBikePrice(
      values.mitglied,
      values.bikes[0] ?? emptyBike(),
    );
    return `Codiergebühr: ${methodDescr}: ${formatPrice(price)} € (${member ? 'Mitglied' : 'Nichtmitglied'})`;
  }
  return `Codiergebühr gesamt: ${formatPrice(computeTotalPrice(values))} € (${values.bikes.length} Fahrräder/Anhänger, ${values.mitglied ? 'Mitglied' : 'Nichtmitglied'})`;
}

/** VAT math (used by the PDF fee box). */
export function vatAmounts(gross: number, percent: number): { steuer: number; netto: number } {
  const netto = gross / (1 + percent / 100);
  return { steuer: gross - netto, netto };
}

/** VAT info lines for the fee block (empty when VAT off). */
export function vatLines(config: AppConfig, gross: number): string[] {
  if (!config.zeigeUmsatzsteuer) return [];
  const { steuer, netto } = vatAmounts(gross, config.umsatzsteuerProzent);
  return [
    `MwSt: ${formatVatPercent(config.umsatzsteuerProzent)}%, Steuerbetrag: ${formatPrice(steuer)} €`,
    `Nettobetrag: ${formatPrice(netto)} €`,
  ];
}

/**
 * The carbon warning for the PDF, or '' when no carbon frame is coded. Same
 * condition as the price: requires the Klebecodierung (without it a carbon
 * frame is blocked instead of coded), suppressed when ZEIGE_CARBONRAHMEN=false
 * and for a trailer (readForm masks the value; the guard covers hand-built
 * snapshots). Evaluated per bike entry — every page pair carries the warning
 * of its own bike. Two lines — the fee frame width (77 mm) cannot hold the
 * sentence on one line at 10 pt bold; the method name follows the configured
 * frame marking (Nadel-/Gravurmarkierung).
 */
export function carbonWarningText(config: AppConfig, bike: BikeEntry): string {
  const carbon =
    config.zeigeCarbonRahmen && config.codierKlebecodierung && bike.carbonRahmen && !bike.anhaenger;
  return carbon ? `Achtung Carbon-Rahmen:\nKeine ${frameMethodText(config)} anbringen` : '';
}

/**
 * Fee block lines for the PDF — the same fee information as the page price
 * bar, but for ONE bike entry: each page pair carries the fee of its own
 * bike. The extra-label price note stays on the page only.
 */
export function pdfFeeLines(config: AppConfig, member: boolean, bike: BikeEntry): string[] {
  const { price, methodDescr, carbonBlocked } = computeBikePrice(member, bike);
  if (carbonBlocked) return [CARBON_BLOCKED_TEXT];
  if (!config.zeigePreise) return [`Codierung von ${methodDescr}`];
  return [
    `Gebühr: ${formatPrice(price)} € (${member ? 'Mitglied' : 'Nichtmitglied'})`,
    `für Codierung von ${methodDescr}`,
    ...vatLines(config, price),
  ];
}
