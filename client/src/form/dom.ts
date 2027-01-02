/**
 * DOM wiring helpers: datalist building, busy states, price line, EIN box,
 * genPdf gate, message display.
 */

import { einDisplayText } from '../ein.js';
import { CONFIG } from '../configTypes.js';
import {
  anyCarbonBlocked,
  anyValidationErrors,
  CARBON_BLOCKED_TEXT,
  extraEtikettNoteText,
  fieldAvailability,
  isCodeGenerateable,
  priceLineText,
} from '../values.js';
import type { FormValues, StreetcodeState } from '../values.js';
import { EIN_UPM } from '../generated/einGlyphs.js';
import { setComboEnabled, syncComboArrows } from './combobox.js';
import { renderEinSvg } from './einSvg.js';
import type { BuiltPage } from './page.js';

export function buildDatalist(
  dl: HTMLDataListElement,
  entries: Array<{ value: string; label?: string }>,
): void {
  dl.replaceChildren();
  for (const entry of entries) {
    const opt = dl.ownerDocument.createElement('option');
    opt.value = entry.value;
    if (entry.label !== undefined) opt.label = entry.label;
    dl.append(opt);
  }
  // Pfeil nur anzeigen, solange Vorschläge existieren; ggf. offene Liste zu
  // (combobox.ts) — data-list verknüpft Input und Datalist
  syncComboArrows(dl.ownerDocument);
}

function fieldContainer(doc: Document, id: string): HTMLElement {
  return doc.getElementById(id)?.closest('.input-text, .input-check') as HTMLElement;
}

/** Show/remove the red validation message below the field (or hide it while busy). */
export function showMessage(doc: Document, fieldId: string, msg: string | false): void {
  const container = fieldContainer(doc, fieldId);
  if (!container) return;
  const existing = container.querySelector(':scope > .validation-msg');
  if (msg === false) {
    existing?.remove();
    return;
  }
  const p = (existing ?? doc.createElement('p')) as HTMLParagraphElement;
  p.className = 'validation-msg';
  p.textContent = msg;
  if (!existing) container.append(p);
}

/** Busy indicator on Ort/Straße while a resolution is in flight. */
export function setBusy(doc: Document, fieldId: 'ort' | 'strasse', busy: boolean): void {
  const container = fieldContainer(doc, fieldId);
  container?.classList.toggle('busy', busy);
}

/** Felder der Abschnitte „Fahrrad/Anhänger“ hängen am Anhänger-Toggle und
 *  voneinander ab (values.ts → fieldAvailability): bei aktiviertem
 *  Anhänger-Toggle werden die Fahrrad-Felder (Radtyp, Rahmenform, Schaltung,
 *  Anzahl Gänge, Carbon-Rahmen, Pedelec/E-Bike, Akku codieren) ausgeblendet —
 *  nicht geleert: die Einträge bleiben im DOM erhalten, damit ein
 *  versehentlich aktivierter Toggle durch erneutes Klicken rückgängig
 *  gemacht werden kann. Verarbeitet werden die Werte ab values.ts →
 *  readForm nicht mehr (maskTrailerIrrelevantFields): Preis, PDF, QR,
 *  EIN-Box und Fehler-Mail sehen sie neutralisiert. „Akku codieren“ setzt
 *  außerhalb des Anhänger-Falls ein Pedelec/E-Bike voraus — ohne E-Bike
 *  bleibt der Toggle sichtbar, wird aber deaktiviert und geleert, damit
 *  kein Akku-Aufpreis stehen bleibt, den der Nutzer nicht abwählen könnte.
 *  Läuft je Abschnitt (jeder Abschnitt hat eigene Toggle), No-op für Felder,
 *  die per Konfiguration fehlen (ZEIGE_AKKU/ZEIGE_CARBONRAHMEN = false). */
export function syncBikeFields(doc: Document): void {
  for (const section of doc.querySelectorAll<HTMLElement>('.bike-section')) {
    syncBikeSection(section);
  }
}

function syncBikeSection(section: HTMLElement): void {
  // Der Anhänger-Toggle ist die einzige Quelle (bike.anhaenger) — hier nur
  // lesen, nie spiegeln: der Toggle selbst (resolve.ts) und QR-Prefill setzen
  // ihn, alles Weitere hängt an fieldAvailability.
  const field = (name: string): HTMLInputElement | null =>
    section.querySelector<HTMLInputElement>(`[data-field="${name}"]`);
  const anhaenger = field('anhaenger')?.checked ?? false;
  const ebike = field('ebike')?.checked ?? false;
  const allowed = fieldAvailability(anhaenger, ebike);
  // Anhänger aktiv → Fahrrad-Felder ausblenden (Werte bleiben erhalten),
  // inaktiv → einblenden. Das Ausblenden folgt allein dem Anhänger-Toggle:
  // „Akku codieren“ bleibt ohne E-Bike sichtbar, nur deaktiviert (unten).
  setFieldHidden(section, 'typ', !allowed.typ);
  setFieldHidden(section, 'art', !allowed.art);
  setFieldHidden(section, 'schaltung', !allowed.schaltung);
  setFieldHidden(section, 'anzGaenge', !allowed.anzGaenge);
  setFieldHidden(section, 'carbonRahmen', !allowed.carbonRahmen);
  setFieldHidden(section, 'ebike', !allowed.ebike);
  setFieldHidden(section, 'akku', anhaenger);
  // Ohne Anhänger: „Akku codieren“ setzt ein Pedelec/E-Bike voraus — ohne
  // E-Bike wird der Toggle deaktiviert und geleert (Aufpreis darf nicht
  // stehen bleiben).
  if (!anhaenger) setToggleEnabled(section, 'akku', allowed.akku);
  // Carbon-Rahmen ohne angebotene Klebecodierung: kein Codierauftrag möglich —
  // Fehlermeldung direkt am Toggle (Config-Block, unabhängig vom
  // touched-Status; der Anhänger-Pfad maskiert Carbon ohnehin).
  const carbonInput = field('carbonRahmen');
  if (carbonInput) {
    const blocked = !anhaenger && carbonInput.checked && !CONFIG.codierKlebecodierung;
    showMessage(section.ownerDocument, carbonInput.id, blocked ? CARBON_BLOCKED_TEXT : false);
  }
}

/** Feld ausblenden/einblenden, ohne den Wert anzufassen (Anhänger-Toggle):
 *  der Container verschwindet per CSS-Klasse aus dem Raster; Textfelder
 *  werden zusätzlich über setComboEnabled gesperrt — das schließt eine
 *  ggf. offene Vorschlagsliste zusammen mit dem Feld. */
function setFieldHidden(section: HTMLElement, field: string, hidden: boolean): void {
  const input = section.querySelector<HTMLInputElement>(`[data-field="${field}"]`);
  if (!input) return; // per Konfiguration nicht vorhanden
  input.closest('.input-text, .input-check')?.classList.toggle('field-hidden', hidden);
  if (input.closest('.input-text')) setComboEnabled(input, !hidden);
}

function setToggleEnabled(section: HTMLElement, field: string, enabled: boolean): void {
  const input = section.querySelector<HTMLInputElement>(`[data-field="${field}"]`);
  if (!input) return;
  input.disabled = !enabled;
  if (!enabled) input.checked = false;
  input.closest('.input-check')?.classList.toggle('disabled', !enabled);
}

/** Live price line — no-op when zeigePreise=false (element absent). */
export function updatePriceLine(page: BuiltPage, values: FormValues): void {
  if (!page.price) return;
  page.price.textContent = priceLineText(values);
  // Zusatzinfo nur, wenn tatsächlich Sicherheitsetiketten verwendet werden
  // (Carbon-Rahmen oder Akku) — sonst bleibt sie leer (CSS blendet sie aus).
  if (page.priceNote) page.priceNote.textContent = extraEtikettNoteText(values);
}

/** EIN box: visible iff a code may be produced (isCodeGenerateable — EIN
 *  valid and no unprintable freetext); shows einDisplayText as SVG paths
 *  (einSvg.ts) — raw when umlauts are kept in the barcode, transliterated
 *  otherwise (== barcode content). Product decision: with unprintable
 *  characters or non-transliteratable initials no code is shown at all. */
export function updateEinBox(page: BuiltPage, values: FormValues, state: StreetcodeState): void {
  const valid = isCodeGenerateable(values, state);
  page.einBox.style.display = valid ? '' : 'none';
  if (!valid) return;
  const text = einDisplayText(values, state);
  const svg = renderEinSvg(page.einCode.ownerDocument, text);
  // SVG-Pfade (Optik) + unsichtbare Textebene (markier-/kopierbar, Nachtrag 5m)
  page.einCode.replaceChildren(svg, page.einCodeText);
  page.einCodeText.textContent = text;
  fitEinCodeText(page, svg);
}

/** Passt die unsichtbare EIN-Textebene an das gerenderte SVG an: Font-Größe
 *  = gerenderte SVG-Breite / viewBox-Breite × UPM, damit die (transparente)
 *  Schrift deckungsgleich über den Punkten liegt und die Markierung passt.
 *  Misslingt die Messung (z. B. jsdom: Breite 0), bleibt die CSS-Größe. */
export function fitEinCodeText(page: BuiltPage, svg?: SVGSVGElement): void {
  const el = svg ?? page.einCode.querySelector('svg');
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const vb = (el.getAttribute('viewBox') ?? '').trim().split(/\s+/).map(Number);
  if (rect.width <= 0 || vb.length !== 4 || !(vb[2] > 0)) return;
  const scale = rect.width / vb[2]; // px pro Font-Einheit
  page.einCodeText.style.fontSize = `${(scale * EIN_UPM).toFixed(2)}px`;
}

/** genPdf gating — computed live on every input event. A carbon frame
 *  without the Klebecodierung blocks the order entirely; so do unprintable
 *  characters and non-transliteratable initials (isCodeGenerateable). */
export function genPdfEnabled(values: FormValues, state: StreetcodeState): boolean {
  return Boolean(
    isCodeGenerateable(values, state) &&
      state.city?.plateCode &&
      state.city?.subCode &&
      state.street?.code &&
      !state.inFlight &&
      !anyValidationErrors(values, state) &&
      !anyCarbonBlocked(values),
  );
}

export function updateGenPdfGate(page: BuiltPage, values: FormValues, state: StreetcodeState): void {
  // while a PDF generation runs, the button stays disabled + spinner
  page.genPdf.disabled = !genPdfEnabled(values, state) || page.genPdf.classList.contains('busy');
}

/** Busy state on "Codierauftrag herunterladen": spinner + disabled while the lazy chunk
 *  (jsPDF + bwip-js) loads and the PDF is generated. */
export function setGenPdfBusy(page: BuiltPage, busy: boolean): void {
  page.genPdf.classList.toggle('busy', busy);
  page.genPdf.disabled = busy;
}

/**
 * German error message directly under the download button (font load or
 * generation failure). Reuses the .validation-msg styling; false removes it.
 * The button is the last form child, so the message is appended after it.
 */
export function showGenPdfError(page: BuiltPage, msg: string | false): void {
  const doc = page.genPdf.ownerDocument;
  const existing = page.genPdf.nextElementSibling;
  const existingMsg =
    existing && existing.tagName === 'P' && existing.classList.contains('validation-msg')
      ? (existing as HTMLParagraphElement)
      : null;
  if (msg === false) {
    existingMsg?.remove();
    return;
  }
  const p = existingMsg ?? (doc.createElement('p') as HTMLParagraphElement);
  p.className = 'validation-msg';
  p.textContent = msg;
  if (!existingMsg) page.genPdf.after(p);
}
