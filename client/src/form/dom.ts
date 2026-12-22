/**
 * DOM wiring helpers: datalist building, busy states, price line, EIN box,
 * genPdf gate, message display.
 */

import { einParts, isEinValid } from '../ein.js';
import { anyValidationErrors, extraEtikettNoteText, fieldAvailability, priceLineText } from '../values.js';
import type { FormValues, StreetcodeState } from '../values.js';
import { setComboEnabled, syncComboArrows } from './combobox.js';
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

/** Felder des Abschnitts „Fahrrad/Anhänger“ hängen am Anhänger-Toggle und
 *  voneinander ab (values.ts → fieldAvailability): bei aktiviertem
 *  Anhänger-Toggle werden die Fahrrad-Felder (Radtyp, Radart, Schaltung,
 *  Anzahl Gänge, Carbon-Rahmen, Pedelec/E-Bike, Akku codieren) ausgeblendet —
 *  nicht geleert: die Einträge bleiben im DOM erhalten, damit ein
 *  versehentlich aktivierter Toggle durch erneutes Klicken rückgängig
 *  gemacht werden kann. Verarbeitet werden die Werte ab values.ts →
 *  readForm nicht mehr (maskTrailerIrrelevantFields): Preis, PDF, QR,
 *  EIN-Box und Fehler-Mail sehen sie neutralisiert. „Akku codieren“ setzt
 *  außerhalb des Anhänger-Falls ein Pedelec/E-Bike voraus — ohne E-Bike
 *  bleibt der Toggle sichtbar, wird aber deaktiviert und geleert, damit
 *  kein Akku-Aufpreis stehen bleibt, den der Nutzer nicht abwählen könnte.
 *  No-op für Felder, die per Konfiguration fehlen
 *  (ZEIGE_AKKU/ZEIGE_CARBONRAHMEN = false). */
export function syncBikeFields(doc: Document): void {
  // Der Anhänger-Toggle ist die einzige Quelle (values.anhaenger) — hier nur
  // lesen, nie spiegeln: der Toggle selbst (resolve.ts) und QR-Prefill setzen
  // ihn, alles Weitere hängt an fieldAvailability.
  const anhaenger = (doc.getElementById('anhaenger') as HTMLInputElement | null)?.checked ?? false;
  const ebike = (doc.getElementById('ebike') as HTMLInputElement | null)?.checked ?? false;
  const allowed = fieldAvailability(anhaenger, ebike);
  // Anhänger aktiv → Fahrrad-Felder ausblenden (Werte bleiben erhalten),
  // inaktiv → einblenden. Das Ausblenden folgt allein dem Anhänger-Toggle:
  // „Akku codieren“ bleibt ohne E-Bike sichtbar, nur deaktiviert (unten).
  setFieldHidden(doc, 'typ', !allowed.typ);
  setFieldHidden(doc, 'art', !allowed.art);
  setFieldHidden(doc, 'schaltung', !allowed.schaltung);
  setFieldHidden(doc, 'anzGaenge', !allowed.anzGaenge);
  setFieldHidden(doc, 'carbonRahmen', !allowed.carbonRahmen);
  setFieldHidden(doc, 'ebike', !allowed.ebike);
  setFieldHidden(doc, 'akku', anhaenger);
  // Ohne Anhänger: „Akku codieren“ setzt ein Pedelec/E-Bike voraus — ohne
  // E-Bike wird der Toggle deaktiviert und geleert (Aufpreis darf nicht
  // stehen bleiben).
  if (!anhaenger) setToggleEnabled(doc, 'akku', allowed.akku);
}

/** Feld ausblenden/einblenden, ohne den Wert anzufassen (Anhänger-Toggle):
 *  der Container verschwindet per CSS-Klasse aus dem Raster; Textfelder
 *  werden zusätzlich über setComboEnabled gesperrt — das schließt eine
 *  ggf. offene Vorschlagsliste zusammen mit dem Feld. */
function setFieldHidden(doc: Document, id: string, hidden: boolean): void {
  const input = doc.getElementById(id) as HTMLInputElement | null;
  if (!input) return; // per Konfiguration nicht vorhanden
  input.closest('.input-text, .input-check')?.classList.toggle('field-hidden', hidden);
  if (input.closest('.input-text')) setComboEnabled(input, !hidden);
}

function setToggleEnabled(doc: Document, id: string, enabled: boolean): void {
  const input = doc.getElementById(id) as HTMLInputElement | null;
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

/** EIN box: visible iff isEinValid; values raw (umlauts untranslated). */
export function updateEinBox(page: BuiltPage, values: FormValues, state: StreetcodeState): void {
  const valid = isEinValid(values, state);
  page.einBox.style.display = valid ? '' : 'none';
  if (!valid) return;
  const parts = einParts(values, state);
  page.einCells['kz'].textContent = parts.kz;
  page.einCells['ags'].textContent = parts.subCode;
  page.einCells['str'].textContent = parts.str;
  page.einCells['hs'].textContent = parts.hs;
  page.einCells['ini'].textContent = parts.ini;
  if (parts.jahr !== undefined) page.einCells['jahr'].textContent = parts.jahr;
}

/** genPdf gating — computed live on every input event. */
export function genPdfEnabled(values: FormValues, state: StreetcodeState): boolean {
  return Boolean(
    isEinValid(values, state) &&
      state.city?.plateCode &&
      state.city?.subCode &&
      state.street?.code &&
      !state.inFlight &&
      !anyValidationErrors(values, state),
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
