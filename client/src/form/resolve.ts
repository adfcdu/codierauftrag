/**
 * Reactive form wiring: touched/eager message timing, debounced + dirty-tracked
 * background streetcode resolution, busy indicators, live genPdf gating.
 */

import {
  readForm,
  sanitizePrefill,
  unprintableMessage,
  validateField,
} from '../values.js';
import type { FormValues, StreetcodeState } from '../values.js';
import { CONFIG } from '../configTypes.js';
import { updateErrorMailLink } from '../errorMail.js';
import {
  buildDatalist,
  fitEinCodeText,
  genPdfEnabled,
  setBusy,
  showGenPdfError,
  showMessage,
  setGenPdfBusy,
  syncBikeFields,
  updateEinBox,
  updateGenPdfGate,
  updatePriceLine,
} from './dom.js';
import type { BuiltPage } from './page.js';
import { shouldWarmOnIdle } from './pdfWarmup.js';
import type { ConnectionLike } from './pdfWarmup.js';

const VALIDATION_IDS = ['vorname', 'nachname', 'ort', 'strasse', 'hausnr'] as const;

export interface WiringOptions {
  fetchFn?: typeof fetch;
  resolveDelayMs?: number; // default 800
}

export interface Wiring {
  state: StreetcodeState;
  page: BuiltPage;
  /** fire a resolution now (blur / datalist pick / QR reload) */
  runResolveNow(): Promise<void>;
  /** (re-)schedule the debounced resolution (default 800 ms without edits) */
  scheduleResolve(delayMs?: number): void;
  /** re-evaluate messages, EIN box, price, gate */
  refreshDisplay(): void;
  setTouched(id: string): void;
  /** fill fields from decoded QR values (does not fire input events) */
  applyPrefill(values: Partial<FormValues>): void;
  dispose(): void;
}


interface StreetcodeResponse {
  state: string;
  city?: string;
  plateCode?: string;
  subCode?: string;
  ags?: string;
  street?: string;
  streetCode?: string;
  candidates?: unknown;
  scope?: string;
  stale?: boolean;
}

interface PendingRequest {
  raw: { ort: string; strasse: string };
  coversOrt: boolean;
  coversStrasse: boolean;
}

export function wireForm(
  doc: Document,
  page: BuiltPage,
  opts: WiringOptions = {},
): Wiring {
  const doFetch = opts.fetchFn ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const delay = opts.resolveDelayMs ?? 800;

  const state: StreetcodeState = { inFlight: false };
  const touched = new Set<string>();
  const errored = new Set<string>();
  let picked: { name: string; ags: string } | undefined;
  let settled = { ort: '', strasse: '' }; // trimmed inputs the current state reflects
  let pending: PendingRequest[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  // ── display ──

  function refreshDisplay(): void {
    // vor readForm: die Fahrrad-Felder hängen am Anhänger- und E-Bike-Toggle
    // (Ausblenden bzw. Akku-Sperre) und müssen den Zustand liefern, aus dem
    // Preis und PDF berechnet werden
    syncBikeFields(doc);
    const values = readForm(doc);
    for (const id of VALIDATION_IDS) {
      const msg = validateField(id, values, state);
      const busy = (id === 'ort' || id === 'strasse') && isFieldBusy(id);
      if (msg === false || busy) {
        showMessage(doc, id, false);
      } else if (touched.has(id) || errored.has(id)) {
        showMessage(doc, id, msg);
        if (!msg.startsWith('geändert von ')) errored.add(id);
      }
    }
    // Nicht druckbare Zeichen in den dynamischen Fahrrad-/Anhänger- und
    // Rahmennummer-Feldern: Meldung direkt am Feld (Label aus dem DOM).
    // Anhänger-maskierte (ausgeblendete) Felder zählen nicht — readForm
    // maskiert sie aus dem Snapshot, das Gate über anyUnprintable ebenso.
    for (const section of Array.from(doc.querySelectorAll<HTMLElement>('.bike-section'))) {
      for (const input of Array.from(
        section.querySelectorAll<HTMLInputElement>('input[data-field]'),
      )) {
        if (input.type !== 'text') continue;
        const label =
          input.closest('.input-text')?.querySelector('label')?.textContent ?? 'Eingabe';
        const hidden = input.closest('.field-hidden') !== null;
        showMessage(doc, input.id, hidden ? false : unprintableMessage(label, input.value));
      }
    }
    updatePriceLine(page, values);
    updateEinBox(page, values, state);
    updateGenPdfGate(page, values, state);
    // Fehlerbericht-Link im Footer trägt immer den aktuellen Formularstand
    updateErrorMailLink(doc, values);
  }

  function isFieldBusy(id: 'ort' | 'strasse'): boolean {
    return pending.some((p) => (id === 'ort' ? p.coversOrt : p.coversStrasse));
  }

  function updateBusy(): void {
    state.inFlight = pending.length > 0;
    setBusy(doc, 'ort', isFieldBusy('ort'));
    setBusy(doc, 'strasse', isFieldBusy('strasse'));
  }

  // ── eager invalidation: stale state can never be displayed ──

  function clearCitySide(): void {
    state.city = undefined;
    state.cityCandidates = undefined;
    state.cityError = undefined;
    state.originalOrt = undefined;
    state.street = undefined; // street codes belong to the resolved city
    state.streetCandidates = undefined;
    state.streetError = undefined;
    state.originalStrasse = undefined;
    settled = { ort: '', strasse: '' };
  }

  function clearStreetSide(): void {
    state.street = undefined;
    state.streetCandidates = undefined;
    state.streetError = undefined;
    state.originalStrasse = undefined;
    settled = { ort: settled.ort, strasse: '' };
  }

  // ── events ──

  function onOrtInput(input: HTMLInputElement): void {
    const value = input.value;
    // datalist pick (or manually typed candidate name): record the AGS
    const cand = state.cityCandidates?.find((c) => c.name === value);
    if (cand) {
      picked = { name: cand.name, ags: cand.ags };
      touched.add('ort');
    } else if (picked && picked.name !== value) {
      picked = undefined;
    }
    if (value.trim() !== settled.ort) clearCitySide();
    scheduleResolve();
    refreshDisplay();
  }

  function onStrasseInput(input: HTMLInputElement): void {
    const value = input.value;
    const cand = state.streetCandidates?.find((s) => s === value);
    if (cand) touched.add('strasse');
    if (value.trim() !== settled.strasse) clearStreetSide();
    scheduleResolve();
    refreshDisplay();
  }

  function wireField(id: string): void {
    const input = doc.getElementById(id) as HTMLInputElement;
    input.addEventListener('input', () => {
      if (id === 'ort') onOrtInput(input);
      else if (id === 'strasse') onStrasseInput(input);
      else refreshDisplay();
    });
    input.addEventListener('change', () => {
      if (id === 'ort') onOrtInput(input);
      else if (id === 'strasse') onStrasseInput(input);
    });
    input.addEventListener('blur', () => {
      touched.add(id);
      if (id === 'ort' || id === 'strasse') runResolveNow();
      refreshDisplay();
    });
  }

  // Owner-Felder: statische IDs, direkt verdrahtet (ort/strasse mit
  // Resolve-Logik). Die Fahrrad/Anhänger-Felder leben in dynamischen
  // Abschnitten und laufen über die Delegation weiter unten.
  for (const id of ['vorname', 'nachname', 'ort', 'strasse', 'hausnr']) {
    wireField(id);
  }
  const mitglied = doc.getElementById('mitglied') as HTMLInputElement | null;
  mitglied?.addEventListener('change', () => refreshDisplay());

  // Unsichtbare EIN-Textebene (Nachtrag 5m): bei Fenstergrößenänderung neu
  // an das SVG-Maß anpassen (Font-Größe hängt von der gerenderten Breite ab).
  doc.defaultView?.addEventListener('resize', () => fitEinCodeText(page));

  // Dynamische Fahrrad/Anhänger-Abschnitte und Rahmennummer-Zeilen
  // (page.ts → BuiltPage.bikes): Die Abschnitte und Zeilen existieren zur
  // Wire-Zeit teils erst zur Laufzeit, daher laufen Klicks auf +/− und
  // Eingaben in den Abschnitten über Delegation am Formular. Hinzufügen
  // und Entfernen ist weich (page.ts): − klinkst Abschnitt/Zeile samt
  // aller Eingaben aus und parkt sie auf einem Stapel (ab dann zählt er
  // nirgends mehr mit), + holt das zuletzt Entfernte mit allen Eingaben
  // zurück, bevor eine neue Section/Zeile gebaut wird. Nach dem
  // Hinzufügen wandert der Fokus in das neue Feld, nach dem Entfernen auf
  // den + Button der letzten Zeile/des letzten Abschnitts (der geklickte
  // Button wird beim Neusetzen der Aktionen ersetzt und verlöre den Fokus).
  page.form.addEventListener('click', (e) => {
    const target = e.target as Element | null;
    if (target?.closest?.('.bike-add')) {
      const section = page.bikes.add();
      section?.querySelector<HTMLInputElement>('[data-field="marke"]')?.focus();
      refreshDisplay();
      return;
    }
    const bikeRemove = target?.closest?.('.bike-remove');
    if (bikeRemove) {
      const section = bikeRemove.closest('.bike-section') as HTMLElement | null;
      if (section) page.bikes.remove(section);
      page.form.querySelector<HTMLButtonElement>('.bike-add')?.focus();
      refreshDisplay();
      return;
    }
    if (target?.closest?.('.rahmennummer-add')) {
      const section = target.closest('.bike-section') as HTMLElement | null;
      const row = section ? page.bikes.rahmennummernOf(section).addRow() : null;
      row?.querySelector('input')?.focus();
      refreshDisplay();
      return;
    }
    const remove = target?.closest?.('.rahmennummer-remove');
    if (remove) {
      const row = remove.closest('.rahmennummer-row');
      const section = remove.closest('.bike-section') as HTMLElement | null;
      if (row && section) page.bikes.rahmennummernOf(section).removeRow(row as HTMLElement);
      section?.querySelector<HTMLButtonElement>('.rahmennummer-add')?.focus();
      refreshDisplay();
    }
  });
  page.form.addEventListener('input', (e) => {
    if ((e.target as Element | null)?.closest?.('.bike-section')) refreshDisplay();
  });
  page.form.addEventListener('change', (e) => {
    if ((e.target as Element | null)?.closest?.('.bike-section')) refreshDisplay();
  });

  // Codierauftrag herunterladen: lazy chunk (jsPDF + bwip-js stay out of the initial bundle).
  // While the chunk loads and the PDF is generated the button shows a busy
  // spinner — on mobile that can take a while.
  // MIN_BUSY_MS: keep the lock for at least this long after the click, even
  // when the (pre-warmed) generation finishes much faster — an accidental
  // double-click must not trigger a second PDF, and the spinner must not
  // flicker. Not a debounce: real clicks are never delayed, rapid repeats
  // within the window are dropped.
  const MIN_BUSY_MS = 1500; // comfortably above the typical double-click interval (~500 ms)
  let pdfBusy = false;
  let pdfBusyTimer: ReturnType<typeof setTimeout> | undefined;
  page.genPdf.addEventListener('click', () => {
    const values = readForm(doc);
    if (!genPdfEnabled(values, state) || pdfBusy) return; // the gate is live — never generate an invalid PDF
    pdfBusy = true;
    showGenPdfError(page, false); // clear a previous failure message
    const startedAt = Date.now();
    setGenPdfBusy(page, true);
    void (async () => {
      try {
        const { generatePdf } = await import('../pdf/pdf.js');
        await generatePdf(CONFIG, { values, state });
      } catch (err) {
        // FontLoadError carries its own German message; anything else gets a
        // generic one. No import of the error class — it lives in the lazy
        // chunk, so the check duck-types on the error name.
        showGenPdfError(
          page,
          err instanceof Error && err.name === 'FontLoadError'
            ? err.message
            : 'Der Codierauftrag konnte nicht erstellt werden. Bitte versuche es erneut.',
        );
        console.error('PDF-Generierung fehlgeschlagen:', err);
      } finally {
        const remaining = MIN_BUSY_MS - (Date.now() - startedAt);
        pdfBusyTimer = setTimeout(() => {
          pdfBusy = false;
          setGenPdfBusy(page, false);
          refreshDisplay(); // recompute the gate from the live form values
        }, Math.max(0, remaining));
      }
    })();
  });

  // Warm the lazy PDF chunk while the user fills the form — the first
  // interaction (typing, tapping into a field, toggling) starts the download
  // in the background, so the later click-import resolves from the
  // already-loaded module registry. On failure the flag resets and the next
  // interaction retries; the click handler stays the safety net either way.
  // pointerdown on the button closes the gaps the form events leave: iOS
  // Safari does not focus buttons on tap (no focusin) and click fires only
  // after touchend — pointerdown starts the load when the finger lands.
  // applyPrefill (QR reload) warms explicitly because programmatic value
  // setting fires no input events.
  let pdfChunkWarm = false;
  const warmPdfChunk = (): void => {
    if (pdfChunkWarm) return;
    pdfChunkWarm = true;
    import('../pdf/pdf.js').catch(() => {
      pdfChunkWarm = false;
    });
    // The PDF embeds the ADFC logo — pdf.ts loadLogo() fetches it at
    // generation time. Prefetch it alongside the chunk (same URL string →
    // same HTTP cache entry) so the click path only revalidates (304)
    // instead of downloading ~36 kB serially. Best-effort, never blocks.
    void doFetch('img/ADFC-logo-white.png').catch(() => { /* prefetch is best-effort */ });
    // Same for the embedded PDF fonts (client/src/pdf/font.ts fetches these
    // exact root-relative URLs at generation time; brotli-compressed by
    // precompress.mjs, ~44–46 kB each on the wire).
    void doFetch('/fonts/Roboto-Regular.subset.ttf').catch(() => { /* prefetch is best-effort */ });
    void doFetch('/fonts/Roboto-Bold.subset.ttf').catch(() => { /* prefetch is best-effort */ });
  };
  page.form.addEventListener('input', warmPdfChunk);
  page.form.addEventListener('focusin', warmPdfChunk);
  page.genPdf.addEventListener('pointerdown', warmPdfChunk);

  // Idle warm-up: on good connections without data-saver, preload chunk and
  // logo while the page sits idle — since precompression the chunk is only
  // ~168 kB brotli. Gated by shouldWarmOnIdle (pdfWarmup.ts); interaction
  // warming above applies regardless. Safari has no requestIdleCallback →
  // setTimeout fallback.
  const win = doc.defaultView;
  if (win) {
    const nav = win.navigator as Navigator & { connection?: ConnectionLike };
    if (shouldWarmOnIdle(nav.connection)) {
      const idleWin = win as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      };
      if (typeof idleWin.requestIdleCallback === 'function') {
        idleWin.requestIdleCallback(() => warmPdfChunk(), { timeout: 2000 });
      } else {
        win.setTimeout(() => warmPdfChunk(), 1500);
      }
    }
  }

  // ── resolution ──

  function scheduleResolve(delayMs?: number): void {
    clearTimeout(timer);
    timer = setTimeout(() => {
      void runResolve();
    }, delayMs ?? delay);
  }

  async function runResolveNow(): Promise<void> {
    clearTimeout(timer);
    await runResolve();
  }

  async function runResolve(): Promise<void> {
    const values = readForm(doc);
    const ortKey = values.ort.trim();
    const strasseKey = values.strasse.trim();
    if (!ortKey) return; // nothing to resolve without an Ort
    // 1-char Ort wird nicht aufgelöst: das Upstream liest ein einzelnes
    // Zeichen als Kfz-Kennzeichen (z. B. „D“ → Düsseldorf) statt als
    // Präfix — erst ab 2 Zeichen kommen echte Ortsvorschläge
    if (ortKey.length < 2) return;

    const ortNeedsResolve = ortKey !== settled.ort;
    const strasseNeedsResolve = strasseKey !== settled.strasse;
    if (!ortNeedsResolve && !strasseNeedsResolve) return; // dirty tracking: unchanged input → no call

    const pickActive = picked !== undefined && values.ort === picked.name;
    const citySettled = settled.ort === ortKey && (state.city !== undefined);

    let params: Record<string, string> | undefined;
    let coversOrt = false;
    let coversStrasse = false;

    if (pickActive && strasseKey) {
      // city candidate picked: street (re-)resolve via the ags follow-up
      params = { city: values.ort, street: values.strasse, ags: picked!.ags };
      coversOrt = true;
      coversStrasse = true;
    } else if (!citySettled) {
      if (!strasseKey && pickActive) {
        // picked city, no street yet — the city normalizes with the first street resolve
        return;
      }
      // cold lookup: ONE POST carrying city + street together
      params = { city: values.ort, street: values.strasse };
      coversOrt = true;
      coversStrasse = strasseKey !== '';
    } else if (strasseKey) {
      // fresh city, street changed → GET follow-up (never re-POST a resolved city)
      params = { city: values.ort, street: values.strasse, ags: state.city!.ags };
      coversStrasse = true;
    } else {
      return;
    }

    settled = { ort: ortKey, strasse: strasseKey };
    await sendResolve(params, { raw: { ort: values.ort, strasse: values.strasse }, coversOrt, coversStrasse });
  }

  async function sendResolve(
    params: Record<string, string>,
    req: PendingRequest,
  ): Promise<void> {
    pending.push(req);
    updateBusy();
    refreshDisplay();
    const qs = new URLSearchParams(params);
    try {
      const res = await doFetch(`/api/streetcode?${qs.toString()}`);
      // stale response? inputs moved on → drop
      if (isStale(req)) return;
      if (res.status === 502 || res.status === 429) {
        // 429 = rate limited or daily upstream budget spent — same visitor-facing
        // message as an unreachable upstream: try again later
        applyError(req, 'http');
      } else if (res.status === 404) {
        const body = (await res.json()) as StreetcodeResponse;
        applyError(req, 'not_found', body.scope === 'street' ? 'street' : 'city');
      } else if (res.ok) {
        const body = (await res.json()) as StreetcodeResponse;
        if (!isStale(req)) applyResponse(req, body);
      }
    } catch {
      if (!isStale(req)) applyError(req, 'http'); // network failure ≈ upstream unavailable
    } finally {
      pending = pending.filter((p) => p !== req);
      updateBusy();
      refreshDisplay();
    }
  }

  function isStale(req: PendingRequest): boolean {
    const values = readForm(doc);
    return (
      values.ort.trim() !== req.raw.ort.trim() || values.strasse.trim() !== req.raw.strasse.trim()
    );
  }

  function applyError(req: PendingRequest, kind: 'http' | 'not_found', scope?: 'city' | 'street'): void {
    if (kind === 'http') {
      if (req.coversOrt && !state.city) state.cityError = 'http';
      if ((req.coversStrasse || req.raw.strasse.trim() !== '') && !state.street) {
        // quirk: on 502 the street field shows the no-codes text
        state.streetError = 'http';
      }
    } else if (scope === 'street') {
      state.streetError = 'not_found';
    } else {
      state.cityError = 'not_found';
    }
  }

  function applyResponse(req: PendingRequest, body: StreetcodeResponse): void {
    const rawOrt = req.raw.ort;
    const rawStrasse = req.raw.strasse;
    if (body.state === 'single') {
      state.city = {
        name: body.city!,
        plateCode: body.plateCode!,
        subCode: body.subCode!,
        ags: body.ags!,
      };
      state.cityCandidates = undefined;
      state.cityError = undefined;
      state.originalOrt = rawOrt;
      if (body.street !== undefined) {
        state.street = { name: body.street, code: body.streetCode! };
        state.streetCandidates = undefined;
        state.streetError = undefined;
        state.originalStrasse = rawStrasse;
        setInputValue(doc, 'strasse', body.street);
      } else {
        state.street = undefined;
        state.streetCandidates = undefined;
        if (rawStrasse.trim() !== '') state.streetError = 'not_found';
      }
      // the Ort field shows the canonical name
      setInputValue(doc, 'ort', body.city!);
      // the resolved values stay visible as proposals: the dropdown arrow
      // stays and (while the field is focused) the list auto-opens with the
      // resolved entry instead of vanishing after a normalized single match
      buildDatalist(page.datalistOrt, [{ value: body.city! }]);
      if (body.street !== undefined) buildDatalist(page.datalistStrasse, [{ value: body.street }]);
      settled = { ort: body.city!.trim(), strasse: readForm(doc).strasse.trim() };
    } else if (body.state === 'street_candidates') {
      state.city = {
        name: body.city!,
        plateCode: body.plateCode!,
        subCode: body.subCode!,
        ags: body.ags!,
      };
      state.cityCandidates = undefined;
      state.cityError = undefined;
      state.originalOrt = rawOrt;
      state.street = undefined;
      state.streetError = undefined;
      state.originalStrasse = undefined;
      state.streetCandidates = (body.candidates as Array<{ street: string }>).map((c) => c.street);
      setInputValue(doc, 'ort', body.city!);
      buildDatalist(page.datalistOrt, [{ value: body.city! }]);
      buildDatalist(page.datalistStrasse, state.streetCandidates.map((s) => ({ value: s })));
      settled = { ort: body.city!.trim(), strasse: rawStrasse.trim() };
    } else if (body.state === 'city_candidates') {
      state.cityCandidates = (body.candidates as Array<{
        name: string;
        plz: string;
        kz: string;
        ags: string;
      }>).map((c) => ({ name: c.name, plz: c.plz, kz: c.kz, ags: c.ags }));
      state.city = undefined;
      state.cityError = undefined;
      state.street = undefined;
      state.streetCandidates = undefined;
      state.streetError = undefined;
      state.originalOrt = undefined;
      state.originalStrasse = undefined;
      buildDatalist(
        page.datalistOrt,
        state.cityCandidates.map((c) => ({
          value: c.name,
          // plz = KOMMA-GETRENNTE Liste (Upstream liefert alle PLZ des Orts,
          // z. B. '67433,67434,67435' — wie die Legacy-Anwendung)
          label: c.plz ? `${c.name} (PLZ: ${c.plz})` : c.name,
        })),
      );
      settled = { ort: rawOrt.trim(), strasse: rawStrasse.trim() };
    } else if (body.state === 'not_found') {
      if (body.scope === 'street') state.streetError = 'not_found';
      else state.cityError = 'not_found';
      settled = { ort: rawOrt.trim(), strasse: rawStrasse.trim() };
    }
    // `stale: true` is silently accepted
  }

  function setInputValue(target: Document, id: string, value: string): void {
    const input = target.getElementById(id) as HTMLInputElement;
    if (input.value !== value) input.value = value; // programmatic — fires no input event
  }

  return {
    state,
    page,
    runResolveNow,
    scheduleResolve,
    refreshDisplay,
    setTouched(id: string) {
      touched.add(id);
      refreshDisplay();
    },
    applyPrefill(rawValues: Partial<FormValues>) {
      // QR-Reload: NFC + stilles Verwerfen nicht druckbarer Werte
      // (values.ts → sanitizePrefill, Nutzer-Entscheid 2026-12-30).
      const values = sanitizePrefill(rawValues);
      for (const id of ['vorname', 'nachname', 'ort', 'strasse', 'hausnr'] as const) {
        const value = values[id];
        if (typeof value !== 'string') continue;
        const input = doc.getElementById(id) as HTMLInputElement | null;
        if (input) input.value = value;
      }
      if (typeof values.mitglied === 'boolean') {
        const input = doc.getElementById('mitglied') as HTMLInputElement | null;
        if (input) input.checked = values.mitglied;
      }
      if (values.bikes) {
        // dynamische Abschnitte neu aufbauen statt einzelner Inputs
        page.bikes.set(values.bikes);
      }
      if (values.ort?.trim()) clearCitySide();
      if (values.strasse?.trim() !== undefined) clearStreetSide();
      refreshDisplay();
      // QR reload: the prefilled form makes the download the likely next
      // step, and programmatic prefill fires no input/focusin events.
      warmPdfChunk();
    },
    dispose() {
      clearTimeout(timer);
      clearTimeout(pdfBusyTimer);
    },
  };
}
