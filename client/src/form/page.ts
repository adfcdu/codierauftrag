/**
 * Page builders — header, instructions, checklist, form, EIN box, price line,
 * footer. All user-facing texts verbatim. Safe DOM APIs only — no innerHTML
 * with data.
 */

import type { AppConfig } from '../configTypes.js';
import { errorMailHref } from '../errorMail.js';
import {
  BIKE_CHECKBOXES,
  BIKE_TEXT_FIELDS,
  MAX_BIKES,
  MAX_RAHMENNUMMERN,
  readForm,
} from '../values.js';
import type { BikeEntry, RahmennummerEntry } from '../values.js';
import { attachCombobox, syncComboArrows } from './combobox.js';

/** Radtyp suggestions, sorted by typical frequency in Germany — most common
 *  first, so laypeople find their type quickly. Grounding: ZIV market data
 *  2025 (sales leaders Trekkingrad 31.3 %, Mountainbike 21.4 %, Cityrad/
 *  Urban 16.6 %) plus stock presence (Hollandrad and Kinderrad/Jugendrad
 *  are very common on the road despite lower current sales). Free text
 *  remains possible via the datalist combobox. */
export const TYP_LIST = [
  'Citybike',
  'Trekkingrad',
  'Mountainbike',
  'Hollandrad',
  'Kinderrad',
  'Jugendrad',
  'Rennrad',
  'Gravelrad',
  'Faltrad',
  'Hybrid/Fitnessbike',
  'Lastenrad',
  'Cruiser',
  'Dreirad',
  'Liegerad',
  'Tandem',
];

/** Rahmenform statt der veralteten Damenrad/Herrenrad-Kategorien — nach
 *  typischer Häufigkeit sortiert. Die Aliase dienen der Laien-Erkennung:
 *  Diamant/Herrenrad = gerades Oberrohr („Herrenrad“ ist der bekannte
 *  Begriff), Trapez/Unisex = schräg abfallendes Oberrohr, Wave-/
 *  Tiefeinsteiger = geschwungenes tiefes Oberrohr, Mixte = zwei dünne
 *  seitliche Oberrohre. „Damenrad“ bleibt bewusst ohne Alias, weil es
 *  historisch Wave-, Trapez- und Mixte-Rahmen bezeichnete. Freitext bleibt
 *  über die Datalist-Combobox möglich (alte QR-Links mit art=Damenrad
 *  o. ä. bleiben gültig). */
export const ART_LIST = [
  'Diamant/Herrenrad',
  'Trapez/Unisex',
  'Wave-/Tiefeinsteiger',
  'Mixte-Rahmen',
  'Sonderform',
];

export const SCHALTUNG_LIST = [
  'Kette',
  'Nabe',
  'Fixie',
  'Tretlagergetriebe',
  'Kombischaltung',
  'stufenlos',
  'ohne',
];

/** Gangzahlen für das Dropdown „Anzahl Gänge“ — 0–36 wie die früheren
 *  min/max-Grenzen des Zahlenfelds. */
export const GAENGE_LIST = Array.from({ length: 37 }, (_, i) => String(i));

/** Frame-number positions, sorted by typical frequency (sources: ADFC
 *  codierung.adfc.de/codierung/rahmennummern, Wikipedia "Rahmennummer"):
 *  bottom-bracket underside is by far the most common, then seat tube,
 *  down tube, top tube, head tube; the motor housing matters on e-bikes
 *  with a mid-drive (the drive occupies the bottom bracket); the
 *  Pletscherplatte is a rare manufacturer location (better known as the
 *  ADFC code engraving spot). "Vorderrohr" from the upstream form was a
 *  typo for "Unterrohr" (down tube). Free text remains possible via the
 *  datalist combobox. */
export const NR_POS_LIST = [
  'Tretlager (unten)',
  'Sattelrohr',
  'Unterrohr',
  'Oberrohr',
  'Steuerrohr',
  'Motorgehäuse',
  'Pletscherplatte',
];

/** Field maxlengths. */
export const MAX_LENGTHS: Record<string, number> = {
  vorname: 30,
  nachname: 30,
  ort: 30,
  strasse: 60,
  hausnr: 10,
  marke: 30,
  modell: 40,
  farbe: 30,
  rahmenNr: 20,
  typ: 30,
  art: 30,
  schaltung: 30,
  nrPos: 30,
};

function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function textField(
  doc: Document,
  opts: {
    id: string;
    label: string;
    required?: boolean;
    maxlength?: number;
    list?: string;
    /** data-field name for reading inside dynamic wrappers (bike sections,
     *  frame-number rows) — values.ts reads these instead of the ID. */
    dataField?: string;
  },
): HTMLDivElement {
  const wrap = el(doc, 'div', 'input-text');
  const label = el(doc, 'label', opts.required ? 'required' : undefined, opts.label) as HTMLLabelElement;
  wrap.append(label);
  const input = el(doc, 'input') as HTMLInputElement;
  input.id = opts.id;
  input.name = opts.id;
  if (opts.dataField) input.dataset.field = opts.dataField;
  if (opts.required) input.required = true;
  if (opts.maxlength !== undefined) input.maxLength = opts.maxlength;
  // data-list statt list: das Datalist bleibt reine Datenquelle für die
  // eigene Combobox (combobox.ts) — ohne list-Attribut rendert kein Browser
  // seine native Datalist-UI (Chromium-Pfeil/Popup, Safari)
  if (opts.list) {
    input.dataset.list = opts.list;
    // Kein eigenes Vorschlags-UI des Browsers über unserem LAN-Verlauf
    // (Formular-History-Popup von Firefox/Chromium): es überlagert die
    // eigene Liste mit System-Optik und System-Schriftgröße und sah für
    // Nutzer wie ein "kaputtes" Dropdown aus. Neueingaben in ort/strasse
    // sind ohnehin sinnlos vorzuhalten (Validierung verlangt den
    // kanonischen Namen aus der Liste).
    input.autocomplete = 'off';
  }
  input.type = 'text';
  if (opts.list) {
    // Eigene Combobox (combobox.ts): Pfeil IM Feld, eine gemeinsame Liste
    // für Tippen (Filter) und Pfeil-Klick (alle Werte)
    const combo = el(doc, 'div', 'combo');
    combo.append(input);
    wrap.append(combo);
    attachCombobox(doc, input);
  } else {
    wrap.append(input);
  }
  return wrap;
}

/** Toggle switch: the input stays the semantic state source (values.ts reads
 *  .checked). The only touch target is the switch itself (CSS: label
 *  pointer-events:none, inherited by the text span) — the label text behaves
 *  like the text-field labels (black, no hover, not clickable; they have no
 *  htmlFor either) and the empty grid cell stays inert, so a scrolling tap
 *  cannot flip the toggle (e.g. Carbon-Rahmen). htmlFor keeps the semantic
 *  label association for screen readers and keyboard. */
function checkboxField(
  doc: Document,
  id: string,
  label: string,
  dataField?: string,
): HTMLDivElement {
  const wrap = el(doc, 'div', 'input-check');
  const lab = el(doc, 'label', 'toggle') as HTMLLabelElement;
  lab.htmlFor = id;
  const input = el(doc, 'input') as HTMLInputElement;
  input.type = 'checkbox';
  input.id = id;
  input.name = id;
  if (dataField) input.dataset.field = dataField;
  lab.append(el(doc, 'span', 'toggle-text', label), input);
  wrap.append(lab);
  return wrap;
}

/** Zeilenanfang im Formular-Raster: zwingt das Feld in Spalte 1 einer neuen
 *  Grid-Zeile (ersetzt die früheren div.break-Elemente — der row-gap im CSS
 *  liefert den einheitlichen Zeilenabstand). */
function rowStart<T extends HTMLElement>(node: T): T {
  node.classList.add('row-start');
  return node;
}

export interface BuiltPage {
  form: HTMLFormElement;
  genPdf: HTMLButtonElement;
  price: HTMLSpanElement | null;
  priceNote: HTMLSpanElement | null;
  einBox: HTMLDivElement;
  einCode: HTMLElement;
  /** Unsichtbare Textebene über den EIN-SVG-Punkten (markier-/kopierbar,
   *  Nachtrag 5m) — Inhalt identisch zum SVG-aria-label. */
  einCodeText: HTMLElement;
  datalistOrt: HTMLDataListElement;
  datalistStrasse: HTMLDataListElement;
  bikes: BikeSections;
}

/** Controller for the dynamic frame-number rows of ONE bike section (built
 *  inside buildPage). Rows are `.rahmennummer-row` wrappers whose cells
 *  participate directly in the form grid (CSS: display: contents). */
export interface RahmennummerRows {
  /** Append a row (optionally prefilled); returns the row element, or null
   *  when MAX_RAHMENNUMMERN is reached. Without a prefill entry the most
   *  recently soft-removed row is restored first — at its old position and
   *  with all its inputs. */
  addRow(entry?: RahmennummerEntry): HTMLElement | null;
  /** Soft-remove a row element: it is detached from the section (inputs
   *  kept) and parked on a restore stack — never the first visible row,
   *  never below one visible row. */
  removeRow(row: HTMLElement): void;
  /** Rebuild all rows from entries (QR prefill), capped at MAX_RAHMENNUMMERN;
   *  always leaves at least one row. Discards parked rows. */
  setRows(entries: RahmennummerEntry[]): void;
}

/** Controller for the dynamic „Fahrrad/Anhänger“ sections (built inside
 *  buildPage). Each section is a `.bike-section` wrapper (CSS:
 *  display: contents) starting with its own `h2.section-divider`, holding
 *  the toggle row, the bike fields, its own frame-number rows and a
 *  `.bike-actions` row with the +/− buttons. */
export interface BikeSections {
  /** Append a section (optionally prefilled); returns the section element,
   *  or null when MAX_BIKES is reached. Without a prefill entry the most
   *  recently soft-removed section is restored first — at its old position
   *  and with all its inputs. */
  add(bike?: BikeEntry): HTMLElement | null;
  /** Soft-remove a section element: it is detached from the form (inputs
   *  kept) and parked on a restore stack — never the first visible section,
   *  never below one visible section. */
  remove(section: HTMLElement): void;
  /** Rebuild all sections from entries (QR prefill), capped at MAX_BIKES;
   *  always leaves at least one section. Discards parked sections. */
  set(bikes: BikeEntry[]): void;
  /** All section elements in form order. */
  all(): HTMLElement[];
  /** The frame-number row controller of a section. */
  rahmennummernOf(section: HTMLElement): RahmennummerRows;
}

/** Kontakt-Elemente (E-Mail, Telefon, Info-Links) — identisch im orangen
 *  Struktur-Streifen oben und im Footer unten verwendet. withIcons: im
 *  Streifen ersetzen Symbole die Beschriftungen („E-Mail:“, „Telefon:“)
 *  und die Linktexte, damit der Streifen schmal bleibt. Die Symbole sind
 *  dekorativ (alt=""), die zugänglichen Namen liefern dann aria-label.
 *  listItems: im Streifen sind die Kontakte eine Liste (<ul>), jeder
 *  Eintrag wird dann in ein <li> gelegt; im Footer bleibt es beim <span>. */
function appendContactItems(
  container: HTMLElement,
  config: AppConfig,
  withIcons = false,
  listItems = false,
): void {
  const doc = container.ownerDocument;
  const icon = (file: string): HTMLImageElement => {
    const img = doc.createElement('img');
    img.className = 'strip-icon';
    img.src = `img/${file}`;
    img.alt = '';
    return img;
  };
  // Rahmen für einen Eintrag: <li> in der Liste des Streifens, sonst der
  // bisherige <span> (Footer).
  const entry = (): HTMLElement => {
    const node = listItems ? el(doc, 'li') : el(doc, 'span');
    container.append(node);
    return node;
  };
  if (config.zeigeEmail && config.emailAdresse !== '') {
    const mail = entry();
    const a = el(doc, 'a') as HTMLAnchorElement;
    a.href = `mailto:${config.emailAdresse}`;
    if (withIcons) {
      // Symbol in den Link (nicht daneben), damit es Teil der Klickfläche
      // ist — wie bei Info und Impressum unten. Die Adresse steckt in
      // einem eigenen span, damit sie auf schmalen Screens verschwinden
      // kann und nur das Symbol bleibt.
      a.append(icon('envelope-solid-full.svg'), el(doc, 'span', 'strip-label', config.emailAdresse));
      a.setAttribute('aria-label', `E-Mail: ${config.emailAdresse}`);
    } else {
      // Beschriftung Teil des Links, damit Hover/Klick dasselbe Ziel anspricht
      a.textContent = `E-Mail: ${config.emailAdresse}`;
    }
    mail.append(a);
  }
  if (config.zeigeTelefon && config.telefonNummer !== '') {
    const tel = entry();
    const a = el(doc, 'a') as HTMLAnchorElement;
    // tel:-URI ohne Leerzeichen; Anzeige bleibt mit, wie konfiguriert
    a.href = `tel:${config.telefonNummer.replace(/\s+/g, '')}`;
    if (withIcons) {
      // Symbol in den Link (nicht daneben), damit es Teil der Klickfläche
      // ist — wie bei Info und Impressum unten. Die Nummer steckt in
      // einem eigenen span, damit sie auf schmalen Screens verschwinden
      // kann und nur das Symbol bleibt.
      a.append(icon('phone-solid-full.svg'), el(doc, 'span', 'strip-label', config.telefonNummer));
      a.setAttribute('aria-label', `Telefon: ${config.telefonNummer}`);
    } else {
      a.textContent = `Telefon: ${config.telefonNummer}`;
    }
    tel.append(a);
  }
  if (config.zeigeCodierungInfo) {
    const a = el(doc, 'a') as HTMLAnchorElement;
    if (withIcons) {
      // Kurztext neben dem Symbol; der volle Text bleibt der zugängliche
      // Name (enthält „Info“ als Wortanfang, Label-in-Name bleibt erfüllt)
      a.append(icon('circle-info-solid-full.svg'), el(doc, 'span', 'strip-label', 'Info'));
      a.setAttribute('aria-label', 'Informationen zur Codierung');
    } else {
      a.textContent = 'Informationen zur Codierung';
    }
    a.href = config.codierungInfoUrl;
    a.target = '_blank';
    a.rel = 'noopener';
    entry().append(a);
  }
  const datenschutz = el(doc, 'a') as HTMLAnchorElement;
  if (withIcons) {
    datenschutz.append(icon('section-solid-full.svg'), el(doc, 'span', 'strip-label', 'Impressum'));
    datenschutz.setAttribute('aria-label', 'Impressum und Datenschutz');
  } else {
    datenschutz.textContent = 'Impressum und Datenschutz';
  }
  datenschutz.href = config.datenschutzUrl;
  datenschutz.target = '_blank';
  datenschutz.rel = 'noopener';
  entry().append(datenschutz);
}

export function buildPage(doc: Document, config: AppConfig, mount: HTMLElement): BuiltPage {
  // ── oranger Struktur-Streifen über dem Header: links der ausgeschriebene
  //    Vereinsname (KREIS_VERBAND aus der .env, z. B. „KV Beispielstadt“ →
  //    „Allgemeiner Deutscher Fahrrad-Club KV Beispielstadt e. V.“), rechts
  //    dieselben Kontakt-Elemente wie im Footer (E-Mail, Telefon,
  //    Info-/Recht-Links), hier aber mit Symbolen statt Beschriftungen —
  //    der Streifen bleibt schmal. Aufbau wie im Original: <section> mit
  //    Überschrift und einer benannten Liste der Kontakte, damit
  //    Screenreader eine Überschrift und „4 Einträge“ ansagen. Die
  //    Überschrift ist h2 (nicht h4 wie im Original): diese Seite hat nur
  //    die h1 des Seitentitels, h4 würde zwei Ebenen überspringen ──
  const structureStrip = el(doc, 'section', 'structure-strip');
  const kvName = el(
    doc,
    'h2',
    'structure-strip-kv',
    `Allgemeiner Deutscher Fahrrad-Club ${config.kreisVerband} e. V.`,
  );
  const stripContacts = el(doc, 'ul', 'structure-strip-contact');
  stripContacts.setAttribute('aria-label', 'Kontakt und Informationen');
  appendContactItems(stripContacts, config, true, true);
  structureStrip.append(kvName, stripContacts);
  mount.append(structureStrip);

  // ── header ──
  const header = el(doc, 'div', 'header');
  // Logo-Bild und -Text sind ein gemeinsamer Link auf die KV-Webseite
  // (KV_WEB_URL). Das <a> ist selbst #logo, damit die ganze Logo-Fläche
  // als Klickziel dient und die cqw-Skalierung von #logo-text erhalten
  // bleibt (container-type sitzt auf #logo).
  const logo = el(doc, 'a');
  logo.id = 'logo';
  logo.href = config.kvWebUrl;
  logo.target = '_blank';
  logo.rel = 'noopener';
  const logoPicture = el(doc, 'img') as HTMLImageElement;
  logoPicture.id = 'logo-picture';
  logoPicture.src = 'img/ADFC-logo-white.png';
  logoPicture.alt = 'ADFC-Logo';
  const logoText = el(doc, 'div');
  logoText.id = 'logo-text';
  logoText.textContent = config.logoText;
  logo.append(logoPicture, logoText);
  const headerText = el(doc, 'div', 'header-text');
  // Kopfzeile im Stil des Newsletter-Archivs: Logo + KV-Name links,
  // daneben die schwarze Seitentitel-Überschrift (h1) auf weißem Grund;
  // der oranger Abschlussstrich kommt aus dem CSS. Überschrift und Intro
  // liegen getrennt: Der Header enthält nur Logo und Titel, Intro/CTA
  // folgen darunter (div.page-intro).
  const title = el(doc, 'h1', 'header-title', 'Fahrrad-/Anhänger-Codierauftrag');
  headerText.append(title);
  header.append(logo, headerText);
  mount.append(header);

  // ── Zeile direkt unter dem Header: Intro links, Hinweis-Banner rechts ──
  // .page-top ist das Grid (CSS): ab 701px zwei Spalten — Intro in
  // Spalte 1, Banner gestapelt in Spalte 2; ohne Banner (alle Texte
  // leer) nimmt der Intro-Kasten die volle Inhaltsbreite ein.
  const topRow = el(doc, 'div', 'page-top');

  // ── Intro: normaler Fließtext + orangener CTA ──
  // Kasten im Stil der Formular-Karte „Codierauftrag ausfüllen“
  // (CSS: .page-intro als hellgrauer Körper wie das form-Element).
  const introSection = el(doc, 'div', 'page-intro');
  const intro = el(doc, 'p');
  intro.append(
    doc.createTextNode(
      'Auf dieser Webseite können Sie Ihre Daten für die Codierung Ihres Fahrrades oder Fahrradanhängers erfassen und ausdrucken. Das spart Zeit beim Codierungstermin.',
    ),
  );
  introSection.append(intro);
  // Orangener CTA-Button direkt nach dem Intro-Absatz (schließt den
  // Absatzblock ab); der Datenschutz-Hinweis liegt im Formularblock
  // (form .formhinweis).
  if (config.zeigeCodierungInfo) {
    const p = el(doc, 'p');
    const a = el(doc, 'a') as HTMLAnchorElement;
    // Text in einem span: Hover unterstreicht nur den span (CSS).
    a.append(el(doc, 'span', undefined, 'Informationen zur Codierung'));
    a.href = config.codierungInfoUrl;
    a.target = '_blank';
    a.rel = 'noopener';
    a.classList.add('codierung-info-link');
    p.append(a);
    introSection.append(p);
  }
  topRow.append(introSection);

  // ── Hinweis-Banner (BANNER_1_TEXT / BANNER_2_TEXT / BANNER_3_TEXT, optional BANNER_*_URL) ──
  // Rechte Spalte neben dem Intro, gestapelt; leerer Text = ausgeblendet.
  // Text als textContent — kein innerHTML mit Konfigurationsdaten.
  const nonEmptyBanners = [
    { text: config.banner1Text, url: config.banner1Url },
    { text: config.banner2Text, url: config.banner2Url },
    { text: config.banner3Text, url: config.banner3Url },
  ].filter((b) => b.text !== '');
  if (nonEmptyBanners.length > 0) {
    const banners = el(doc, 'div', 'page-banners');
    for (const banner of nonEmptyBanners) {
      const box = el(doc, 'div', 'page-banner');
      if (banner.url !== '') {
        const a = el(doc, 'a', 'page-banner-link', banner.text);
        a.href = banner.url;
        a.target = '_blank';
        a.rel = 'noopener';
        box.append(a);
      } else {
        box.append(doc.createTextNode(banner.text));
      }
      banners.append(box);
    }
    topRow.append(banners);
  }
  mount.append(topRow);

  // ── instructions ──
  // Wie die Formular-Karte „Codierauftrag ausfüllen“: begrüßtes blaues
  // Banner (div.header-banner wiederverwendet) als Kastenkopf mit der
  // Überschrift, darunter ein weißer Körper (div.instruction-body) mit
  // dem Inhalt — beide Kästen nebeneinander auf dem grauen Band.
  const instructions = el(doc, 'div', 'instructions');
  const instructionCard = (title: string): { card: HTMLDivElement; body: HTMLDivElement } => {
    const card = el(doc, 'div', 'instruction-card');
    const banner = el(doc, 'div', 'header-banner');
    banner.append(el(doc, 'h2', undefined, title));
    card.append(banner);
    const body = el(doc, 'div', 'instruction-body');
    card.append(body);
    return { card, body };
  };
  const stepsCard = instructionCard('Bitte gehen Sie wie folgt vor:');
  const steps = stepsCard.body;
  const stepIcon = (symbol: string, title: string): SVGSVGElement => {
    const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('role', 'img');
    const t = doc.createElementNS('http://www.w3.org/2000/svg', 'title');
    t.textContent = title;
    svg.append(t);
    const use = doc.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `#${symbol}`);
    svg.append(use);
    return svg as unknown as SVGSVGElement;
  };
  const step = (icon: SVGSVGElement, p: HTMLParagraphElement): HTMLDivElement => {
    const div = el(doc, 'div', 'step');
    div.append(icon, p);
    return div;
  };
  if (config.zeigeCodierungBuchen) {
    const p = el(doc, 'p');
    p.append(doc.createTextNode('Einen Termin (im Infoladen) buchen: '));
    const a = el(doc, 'a', 'btn') as HTMLAnchorElement;
    a.href = config.codierungBuchenUrl;
    a.target = '_blank';
    a.rel = 'noopener';
    a.append(
      (() => {
        const s = el(doc, 'span', 'btn-text', 'Zur Buchung');
        return s;
      })(),
      // gleicher Pfeil wie der Codierung-Info-Link (CSS \2192)
      el(doc, 'span', 'btn-arrow', '\u2192'),
    );
    p.append(a);
    steps.append(step(stepIcon('icon-calendar-booking', 'Termin buchen'), p));
  }
  steps.append(
    step(
      stepIcon('icon-keyboard', 'Tastatur'),
      el(doc, 'p', undefined, 'Dieses Formular möglichst vollständig ausfüllen'),
    ),
  );
  // Der „Button“ im Schritt ist ein Anker auf den echten Button unter dem
  // Formular (#genPdf): ein Klick springt dorthin, statt nur so auszusehen.
  const pdfStepP = el(doc, 'p', 'withButton');
  const pdfJump = el(doc, 'a', 'btn');
  pdfJump.href = '#genPdf';
  pdfJump.append(el(doc, 'span', 'btn-text', 'Codierauftrag herunterladen'));
  pdfStepP.append(pdfJump);
  pdfStepP.append(doc.createTextNode(' unter dem Formular klicken.'));
  steps.append(step(stepIcon('icon-mouse-leftclick', 'Mausklick'), pdfStepP));
  const printP = el(doc, 'p', undefined, 'PDF-Datei wenn möglich ausdrucken');
  if (!config.pdfNurEineSeite) {
    printP.append(doc.createTextNode(' '));
    printP.append(el(doc, 'em', undefined, '(ein Blatt je Seite)'));
  }
  printP.append(doc.createTextNode(' oder digital mitbringen'));
  steps.append(step(stepIcon('icon-print', 'Ausdrucken'), printP));

  const checklistCard = instructionCard('Zum Termin mitbringen:');
  const checklistWrap = checklistCard.body;
  const ul = el(doc, 'ul', 'checklist');
  for (const item of [
    'Fahrrad oder Anhänger',
    'Kaufbeleg, Rechnung oder anderer Erwerbsnachweis',
    'Identitätsnachweis (Reisepass nur mit Meldebescheinigung)',
    'Eigentümer-Bestätigung (bei Vorführung durch Dritte)',
    'ADFC-Mitgliedsausweis',
    'Den ausgefüllten Codierauftrag',
  ]) {
    ul.append(el(doc, 'li', undefined, item));
  }
  checklistWrap.append(ul);
  instructions.append(stepsCard.card, checklistCard.card);
  mount.append(instructions);

  // ── form ──
  // Dreispaltiges Raster (coding.css: form als Grid mit repeat(3, 1fr)):
  // Jedes Feld und jeder Toggle belegt genau eine Spalte in voller
  // Zellenbreite — alle Zellen gleich breit und spaltenweise ausgerichtet.
  // Zeilen, die einer unvollständigen Zeile folgen, beginnen mit
  // rowStart(...) in Spalte 1; die h2-Überschriften spannen alle drei
  // Spalten. Der row-gap im CSS hält den Zeilenabstand gleichmäßig.
  const form = el(doc, 'form') as HTMLFormElement;
  form.id = 'form'; // purely structural — no action, no method: the form never submits
  // Datenschutz-Hinweis: erste eigene volle Rasterzeile über der
  // Überschrift "Eigentümer*in" (CSS: form .formhinweis). Text als
  // textContent — kein innerHTML mit Konfigurationsdaten.
  const privacyNote = el(doc, 'p', 'formhinweis');
  privacyNote.append(
    doc.createTextNode('Ihre Daten bleiben in Ihrem Browser. Nur Ort und Straße gehen für die Straßen-Code-Suche an den ADFC.'),
    doc.createTextNode(' '),
  );
  const datenschutzLink = el(doc, 'a', undefined, 'Impressum und Datenschutz');
  datenschutzLink.href = config.datenschutzUrl;
  datenschutzLink.target = '_blank';
  datenschutzLink.rel = 'noopener';
  privacyNote.append(datenschutzLink);
  // Kopfzeile: Überschrift links, Pflichtfeld-Legende rechts — als eigene
  // volle Rasterzeile, damit Legende und Überschrift garantiert gemeinsam
  // in einer Zeile liegen (siehe .form-head im CSS)
  const formHead = el(doc, 'div', 'form-head');
  formHead.append(el(doc, 'h2', undefined, 'Eigentümer*in'), el(doc, 'span', 'required-note', '* = Pflichtfeld'));
  form.append(privacyNote, formHead);
  // Owner-Abschnitt: statische Felder mit festen IDs (resolve.ts/dom.ts
  // verdrahten sie direkt). Die Fahrrad/Anhänger-Abschnitte folgen dynamisch
  // darunter (BikeSections-Controller, siehe unten).
  form.append(
    textField(doc, { id: 'vorname', label: 'Vorname(n)', required: true, maxlength: MAX_LENGTHS['vorname']! }),
    textField(doc, { id: 'nachname', label: 'Nachname', required: true, maxlength: MAX_LENGTHS['nachname']! }),
    checkboxField(doc, 'mitglied', 'ADFC-Mitglied'),
    textField(doc, { id: 'ort', label: 'Ort', required: true, maxlength: MAX_LENGTHS['ort']!, list: 'dl-ort' }),
    textField(doc, { id: 'strasse', label: 'Straße', required: true, maxlength: MAX_LENGTHS['strasse']!, list: 'dl-strasse' }),
    textField(doc, { id: 'hausnr', label: 'Hausnummer', required: true, maxlength: MAX_LENGTHS['hausnr']! }),
  );

  const genPdf = el(doc, 'button') as HTMLButtonElement;
  genPdf.id = 'genPdf';
  genPdf.type = 'button';
  genPdf.disabled = true;
  genPdf.textContent = 'Codierauftrag herunterladen';
  form.append(genPdf);

  // ── EIN box ──
  // Optik nach dem echten Codier-Aufkleber: orangefarbene Karte mit weißem
  // 'adfc' (Platzhalter bis das weiße Logo-Bild kommt) und dem Claim
  // 'RAD IST CODIERT', darunter die EIN als schwarze Zeichen auf
  // silbergrauem Streifen (Punkt-Schrift folgt später — Default-Font).
  const einBox = el(doc, 'div', 'ein-box');
  // weißes ADFC-Logo (295×115) statt Text-Platzhalter
  const einLogo = el(doc, 'img', 'ein-logo') as HTMLImageElement;
  einLogo.src = 'img/adfc.png';
  einLogo.alt = 'ADFC';
  // Claim + Gravurstreifen in einem gemeinsamen Wrapper: rechte Kanten
  // bündig, der sitzt direkt über dem Streifen (wie auf dem Aufkleber)
  const einBody = el(doc, 'div', 'ein-body');
  einBody.append(el(doc, 'span', 'ein-claim', 'RAD IST CODIERT'));
  const einStrip = el(doc, 'div', 'ein-strip');
  // URL-Zeile wie auf dem echten Aufkleber, unten rechts
  const einUrl = el(doc, 'span', 'ein-url', 'www.adfc.de/code');
  // EIN-Code als SVG-Pfade (einSvg.ts) statt Font-Text in einer Tabelle:
  // umgeht den Font-Rasterizer (Hinting-Artefakte je nach Browser/Zoom),
  // skaliert verlustfrei mit der Streifenbreite. updateEinBox (dom.ts)
  // ersetzt den Inhalt bei jeder Eingabe.
  const einCode = el(doc, 'div', 'ein-code');
  // Unsichtbare Textebene über den SVG-Punkten: macht den Code mit der Maus
  // markier- und kopierbar (color: transparent, s. coding.css). aria-hidden,
  // damit Screenreader den Code nicht doppelt lesen (SVG trägt aria-label).
  // Font-Größe passt fitEinCodeText (dom.ts) an das SVG-Maß an.
  const einCodeText = el(doc, 'span', 'ein-code-text');
  einCodeText.setAttribute('aria-hidden', 'true');
  einCode.append(einCodeText);
  einStrip.append(einCode);
  einBody.append(einStrip);
  einBox.append(einLogo, einBody, einUrl);
  einBox.style.display = 'none';
  // EIN-Box in die Formular-Karte, unter dem Eigentümer*-in-Abschnitt und
  // ÜBER dem ersten Fahrrad/Anhänger-Abschnitt (vor genPdf einfügen, bevor
  // die Abschnitte dazukommen — die EIN setzt sich aus genau den
  // Eigentümer-Daten zusammen, Resultat direkt am Ursprung).
  form.insertBefore(einBox, genPdf);

  // ── dynamische Fahrrad/Anhänger-Abschnitte ──
  // Bis zu MAX_BIKES Abschnitte „Fahrrad/Anhänger“, jeder mit eigener
  // h2.section-divider-Überschrift, Toggle-Zeile, Fahrrad-Feldern, eigenen
  // Rahmennummer-Zeilen und einer Aktionszeile (+/−). Jeder Abschnitt ist
  // ein .bike-section-Wrapper (CSS: display:contents — seine Zellen sind
  // direkt Items des Formular-Grids und fluchten so exakt mit den Spalten
  // darüber); der Wrapper dient nur als Einheit zum Hinzufügen/Entfernen
  // ganzer Abschnitte. + steht in der Aktionszeile des letzten Abschnitts
  // (ab dem Limit deaktiviert), − in jeder Aktionszeile ab dem zweiten —
  // der erste Abschnitt bleibt immer stehen. Alle Input-IDs bekommen einen
  // fortlaufenden, nie wiederverwendeten Suffix (die Combobox-Listen-IDs
  // leiten sich davon ab); gelesen werden die Werte über data-field
  // innerhalb des Abschnitts (values.ts → readForm).
  //
  // Entfernen (−) ist WEICH (versehentliches Klick soll nichts zerstören):
  // Abschnitt bzw. Zeile wird samt aller Eingaben und Toggle-Stände aus dem
  // Formular ausgeklinkt — an seiner Stelle bleibt ein Kommentar-Marker,
  // der die alte Position markiert — und auf einem LIFO-Stapel geparkt.
  // Ausgeklinkte Elemente sieht readForm nicht mehr: sie zählen ab dem
  // Entfernen nirgends mit (Preis, PDF, QR, EIN, Fehler-Mail). „+“ holt
  // das zuletzt Entfernte an seiner alten Position mit allen Eingaben
  // zurück, bevor eine neue Section/Zeile gebaut wird.
  let seq = 0;
  const rahmenControllers = new Map<HTMLElement, RahmennummerRows>();

  const buildRahmenRow = (entry?: RahmennummerEntry): HTMLElement => {
    const rowSeq = seq++;
    const row = el(doc, 'div', 'rahmennummer-row');
    const nrField = textField(doc, {
      id: `rahmenNr-${rowSeq}`,
      label: 'Rahmennummer',
      maxlength: MAX_LENGTHS['rahmenNr']!,
      dataField: 'rahmenNr',
    });
    nrField.classList.add('row-start');
    const posField = textField(doc, {
      id: `nrPos-${rowSeq}`,
      label: 'Position Rahmennummer',
      maxlength: MAX_LENGTHS['nrPos']!,
      list: 'dl-nrpos',
      dataField: 'nrPos',
    });
    const actions = el(doc, 'div', 'rahmennummer-actions');
    row.append(nrField, posField, actions);
    if (entry) {
      (nrField.querySelector('input') as HTMLInputElement).value = entry.rahmenNr;
      (posField.querySelector('input') as HTMLInputElement).value = entry.nrPos;
    }
    return row;
  };

  /** Rahmennummer-Controller eines Abschnitts: die Zeilen werden in den
   *  Abschnitt eingefügt (vor dessen .bike-actions-Zeile), +/− je
   *  Zeilenposition wie bisher — − ab der zweiten Zeile, + nur in der
   *  letzten (ab dem Limit deaktiviert). */
  const buildRahmennummerRows = (
    section: HTMLElement,
    sectionActions: HTMLElement,
    entries?: RahmennummerEntry[],
  ): RahmennummerRows => {
    const rows = (): HTMLElement[] =>
      Array.from(section.querySelectorAll<HTMLElement>('.rahmennummer-row'));

    /** +/− und Label-Nummerierung je nach Zeilenposition neu setzen (nach
     *  jedem Hinzufügen/Entfernen): − in jeder Zeile ab der zweiten, + nur
     *  in der letzten (ab dem Limit deaktiviert mit Hinweis). Die Feld-Labels
     *  tragen ab der zweiten Zeile die laufende Nummer („Rahmennummer 2“,
     *  „Position Rahmennummer 2“) — die erste Zeile bleibt unnummeriert
     *  (Web-Formular nur; PDF und Fehlerbericht bleiben unverändert). */
    const refreshActions = (): void => {
      const allRows = rows();
      allRows.forEach((row, i) => {
        const suffix = i === 0 ? '' : ` ${i + 1}`;
        const labels = row.querySelectorAll<HTMLLabelElement>('.input-text > label');
        labels[0]!.textContent = `Rahmennummer${suffix}`;
        labels[1]!.textContent = `Position Rahmennummer${suffix}`;
        const actions = row.querySelector<HTMLElement>('.rahmennummer-actions')!;
        actions.replaceChildren();
        if (i > 0) {
          const remove = el(doc, 'button', 'rahmennummer-remove', '−');
          remove.type = 'button';
          remove.setAttribute('aria-label', `Rahmennummer ${i + 1} entfernen`);
          remove.title = 'Zeile entfernen';
          actions.append(remove);
        }
        if (i === allRows.length - 1) {
          const add = el(doc, 'button', 'rahmennummer-add', '+');
          add.type = 'button';
          add.disabled = allRows.length >= MAX_RAHMENNUMMERN;
          add.setAttribute('aria-label', 'Weitere Rahmennummer hinzufügen');
          add.title = add.disabled
            ? `Maximal ${MAX_RAHMENNUMMERN} Rahmennummern`
            : 'Weitere Zeile hinzufügen';
          actions.append(add);
        }
      });
    };

    /** Geparkte (weich entfernte) Zeilen dieses Abschnitts: LIFO-Stapel aus
     *  Zeile + Kommentar-Marker, der ihre alte Position markiert. */
    const removedRows: Array<{ row: HTMLElement; marker: Comment }> = [];

    const addRow = (entry?: RahmennummerEntry): HTMLElement | null => {
      // „+“ ohne Prefill holt zuerst die zuletzt entfernte Zeile zurück —
      // an ihrer alten Position und mit allen Eingaben; erst wenn der
      // Stapel leer ist, wird eine neue Zeile gebaut.
      if (entry === undefined && rows().length < MAX_RAHMENNUMMERN) {
        const parked = removedRows.pop();
        if (parked) {
          parked.marker.replaceWith(parked.row);
          refreshActions();
          return parked.row;
        }
      }
      if (rows().length >= MAX_RAHMENNUMMERN) return null;
      const row = buildRahmenRow(entry);
      section.insertBefore(row, sectionActions);
      refreshActions();
      return row;
    };

    const controller: RahmennummerRows = {
      addRow,
      removeRow(row) {
        const allRows = rows();
        if (allRows.length <= 1 || allRows[0] === row) return; // die erste Zeile bleibt stehen
        // Weich entfernen: ausklinken statt zerstören — die Eingaben
        // bleiben am Element erhalten, die Zeile zählt ab hier nirgends
        // mehr mit (readForm sieht nur angehängte Zeilen).
        const marker = doc.createComment('rahmennummer-row');
        row.before(marker);
        row.remove();
        removedRows.push({ row, marker });
        refreshActions();
      },
      setRows(newEntries) {
        for (const row of rows()) row.remove();
        // Geparkte Zeilen samt Markern verwerfen (QR-Prefill ersetzt das
        // ganze Formular)
        for (const parked of removedRows) parked.marker.remove();
        removedRows.length = 0;
        const capped = newEntries.slice(0, MAX_RAHMENNUMMERN);
        if (capped.length === 0) addRow();
        else for (const entry of capped) addRow(entry);
      },
    };
    if (entries && entries.length > 0) controller.setRows(entries);
    else addRow(); // Initialzustand: eine leere Zeile
    return controller;
  };

  /** Ein kompletter „Fahrrad/Anhänger“-Abschnitt (Überschrift, Toggle-Zeile,
   *  Felder, eigene Rahmennummer-Zeilen, Aktionszeile) — optional prefilled. */
  const buildBikeSection = (bike?: BikeEntry): HTMLElement => {
    const sectionSeq = seq++;
    const fieldId = (name: string): string => `${name}-${sectionSeq}`;
    const section = el(doc, 'div', 'bike-section');
    section.append(el(doc, 'h2', 'section-divider', 'Fahrrad/Anhänger'));
    // Toggle-Zeile direkt unter der Überschrift: Anhänger | Pedelec/E-Bike | Akku codieren.
    // Der Anhänger-Toggle ist unabhängig vom Radtyp (bike.anhaenger ist die
    // eigene Quelle): bei aktiviertem Toggle werden die Fahrrad-Felder
    // ausgeblendet (dom.ts → syncBikeFields), Preis, PDF und Feldsperren
    // hängen am Flag, nicht am Typ-String. „Akku codieren“ erscheint nur bei
    // ZEIGE_AKKU=true UND angebotener Klebecodierung — ohne Klebecodierung
    // ist die Akku-Codierung nicht möglich und der Toggle entfällt ganz.
    section.append(
      checkboxField(doc, fieldId('anhaenger'), 'Anhänger', 'anhaenger'),
      checkboxField(doc, fieldId('ebike'), 'Pedelec/E-Bike', 'ebike'),
      ...(config.zeigeAkku && config.codierKlebecodierung
        ? [checkboxField(doc, fieldId('akku'), 'Akku codieren', 'akku')]
        : []),
      // Zeile: Marke | Modell | Farbe (row-start: Toggle-Zeile kann unvollständig sein)
      rowStart(textField(doc, { id: fieldId('marke'), label: 'Marke', maxlength: MAX_LENGTHS['marke']!, dataField: 'marke' })),
      textField(doc, { id: fieldId('modell'), label: 'Modell', maxlength: MAX_LENGTHS['modell']!, dataField: 'modell' }),
      textField(doc, { id: fieldId('farbe'), label: 'Farbe', maxlength: MAX_LENGTHS['farbe']!, dataField: 'farbe' }),
      // Zeile: Radtyp | Rahmenform | Carbon-Rahmen (Carbon-Rahmen nur bei
      // zeigeCarbonRahmen — ohne ihn bleibt die Zeile unvollständig; die
      // Schaltung-Zeile darunter beginnt dank row-start trotzdem in Spalte 1).
      // Ohne angebotene Klebecodierung bleibt das Feld sichtbar, führt aber
      // zur Fehlermeldung statt zum Auftrag (dom.ts → syncBikeSection).
      textField(doc, { id: fieldId('typ'), label: 'Radtyp', maxlength: MAX_LENGTHS['typ']!, list: 'dl-typ', dataField: 'typ' }),
      textField(doc, { id: fieldId('art'), label: 'Rahmenform', maxlength: MAX_LENGTHS['art']!, list: 'dl-art', dataField: 'art' }),
      ...(config.zeigeCarbonRahmen ? [checkboxField(doc, fieldId('carbonRahmen'), 'Carbon-Rahmen', 'carbonRahmen')] : []),
      // Eigene Zeile: Schaltung | Anzahl Gänge (row-start als explizite Zeilengrenze)
      rowStart(textField(doc, { id: fieldId('schaltung'), label: 'Schaltung', maxlength: MAX_LENGTHS['schaltung']!, list: 'dl-schaltung', dataField: 'schaltung' })),
      textField(doc, { id: fieldId('anzGaenge'), label: 'Anzahl Gänge', list: 'dl-gaenge', dataField: 'anzGaenge' }),
    );
    // Aktionszeile am Abschnittsende (Buttons setzt refreshBikeActions)
    const sectionActions = el(doc, 'div', 'bike-actions');
    section.append(sectionActions);
    // Eigene Rahmennummer-Zeilen des Abschnitts (vor der Aktionszeile)
    rahmenControllers.set(
      section,
      buildRahmennummerRows(section, sectionActions, bike?.rahmenNummern),
    );
    if (bike) {
      for (const field of BIKE_TEXT_FIELDS) {
        const input = section.querySelector<HTMLInputElement>(`[data-field="${field}"]`);
        if (input) input.value = bike[field];
      }
      for (const field of BIKE_CHECKBOXES) {
        const input = section.querySelector<HTMLInputElement>(`[data-field="${field}"]`);
        if (input) input.checked = bike[field];
      }
    }
    return section;
  };

  const bikeSectionEls = (): HTMLElement[] =>
    Array.from(form.querySelectorAll<HTMLElement>('.bike-section'));

  /** +/− und Überschrift je nach Abschnittsposition neu setzen (nach jedem
   *  Hinzufügen/Entfernen): − in jeder Aktionszeile ab dem zweiten Abschnitt,
   *  + nur in der letzten (ab dem Limit deaktiviert mit Hinweis). Die
   *  Überschrift trägt ab dem zweiten Abschnitt die laufende Nummer
   *  („Fahrrad/Anhänger 2“) — der erste Abschnitt bleibt unnummeriert
   *  (Web-Formular nur; PDF und Fehlerbericht bleiben unverändert). */
  const refreshBikeActions = (): void => {
    const sections = bikeSectionEls();
    sections.forEach((section, i) => {
      const heading = section.querySelector<HTMLElement>('.section-divider')!;
      heading.textContent = i === 0 ? 'Fahrrad/Anhänger' : `Fahrrad/Anhänger ${i + 1}`;
      const actions = section.querySelector<HTMLElement>('.bike-actions')!;
      actions.replaceChildren();
      if (i > 0) {
        const remove = el(doc, 'button', 'bike-remove', '−');
        remove.type = 'button';
        remove.setAttribute('aria-label', `Fahrrad/Anhänger ${i + 1} entfernen`);
        remove.title = 'Abschnitt entfernen';
        actions.append(remove);
      }
      if (i === sections.length - 1) {
        const add = el(doc, 'button', 'bike-add', '+');
        add.type = 'button';
        add.disabled = sections.length >= MAX_BIKES;
        add.setAttribute('aria-label', 'Weiteren Fahrrad/Anhänger-Abschnitt hinzufügen');
        add.title = add.disabled
          ? `Maximal ${MAX_BIKES} Fahrräder/Anhänger`
          : 'Weiteren Abschnitt hinzufügen';
        actions.append(add);
      }
    });
    syncComboArrows(doc);
  };

  /** Geparkte (weich entfernte) Abschnitte: LIFO-Stapel aus Abschnitt +
   *  Kommentar-Marker, der seine alte Position im Formular markiert. */
  const removedSections: Array<{ section: HTMLElement; marker: Comment }> = [];

  const addSection = (bike?: BikeEntry): HTMLElement | null => {
    // „+“ ohne Prefill holt zuerst den zuletzt entfernten Abschnitt zurück
    // (alte Position, alle Eingaben); erst danach wird einer neu gebaut.
    if (bike === undefined && bikeSectionEls().length < MAX_BIKES) {
      const parked = removedSections.pop();
      if (parked) {
        parked.marker.replaceWith(parked.section);
        refreshBikeActions();
        return parked.section;
      }
    }
    if (bikeSectionEls().length >= MAX_BIKES) return null;
    const section = buildBikeSection(bike);
    form.insertBefore(section, genPdf);
    refreshBikeActions();
    return section;
  };

  const bikes: BikeSections = {
    add: addSection,
    remove(section) {
      const sections = bikeSectionEls();
      if (sections.length <= 1 || sections[0] === section) return; // der erste Abschnitt bleibt stehen
      // Weich entfernen: ausklinken statt zerstören — Eingaben, Toggle-
      // Stände und der Rahmennummer-Controller bleiben erhalten, der
      // Abschnitt zählt ab hier nirgends mehr mit (readForm sieht nur
      // angehängte Abschnitte).
      const marker = doc.createComment('bike-section');
      section.before(marker);
      section.remove();
      removedSections.push({ section, marker });
      refreshBikeActions();
    },
    set(entries) {
      for (const section of bikeSectionEls()) section.remove();
      // Geparkte Abschnitte samt Markern verwerfen (QR-Prefill ersetzt das
      // ganze Formular); die Controller-Map wird komplett geleert.
      for (const parked of removedSections) parked.marker.remove();
      removedSections.length = 0;
      rahmenControllers.clear();
      const capped = entries.slice(0, MAX_BIKES);
      if (capped.length === 0) addSection();
      else for (const bike of capped) addSection(bike);
    },
    all: bikeSectionEls,
    rahmennummernOf(section) {
      return rahmenControllers.get(section)!;
    },
  };
  addSection(); // Initialzustand: ein leerer Abschnitt
  // Karte um das Formular — gleiche Optik wie die Header-Text-Karte:
  // blaues Banner (Klasse .header-banner, gemeinsames Styling) über dem
  // hellgrauen Formularkörper (.form-card + form im CSS).
  const formCard = el(doc, 'div', 'form-card');
  const formBanner = el(doc, 'div', 'header-banner');
  formBanner.append(el(doc, 'h2', undefined, 'Codierauftrag ausfüllen'));
  formCard.append(formBanner, form);
  mount.append(formCard);

  // datalists
  const datalistOrt = doc.createElement('datalist');
  datalistOrt.id = 'dl-ort';
  const datalistStrasse = doc.createElement('datalist');
  datalistStrasse.id = 'dl-strasse';
  const staticList = (id: string, entries: string[]): HTMLDataListElement => {
    const dl = doc.createElement('datalist');
    dl.id = id;
    for (const entry of entries) {
      const opt = doc.createElement('option');
      opt.value = entry;
      dl.append(opt);
    }
    return dl;
  };
  form.append(
    datalistOrt,
    datalistStrasse,
    staticList('dl-typ', TYP_LIST),
    staticList('dl-art', ART_LIST),
    staticList('dl-schaltung', SCHALTUNG_LIST),
    staticList('dl-gaenge', GAENGE_LIST),
    staticList('dl-nrpos', NR_POS_LIST),
  );
  syncComboArrows(doc);

  // ── price ──
  let price: HTMLSpanElement | null = null;
  let priceNote: HTMLSpanElement | null = null;
  if (config.zeigePreise) {
    // Preis in eigener blauer Leiste (Farbband wie das Header-Banner) —
    // hebt die Zeile auch im Initialzustand (ohne EIN-Tabelle) klar vom
    // Footer ab
    const priceBar = el(doc, 'div', 'price-bar');
    price = el(doc, 'span') as HTMLSpanElement;
    price.id = 'price';
    // Zusatzinfo unter der Preiszeile: der Preis je weiterem
    // Sicherheitsetikett (halber Etikettengrundpreis) — steht so auch in
    // der Preisliste des ADFC. Inhalt setzt updatePriceLine (dom.ts), weil
    // die Zeile nur bei einer Etiketten-Codierung erscheint.
    priceNote = el(doc, 'span') as HTMLSpanElement;
    priceNote.id = 'price-note';
    priceBar.append(price, priceNote);
    mount.append(priceBar);
  }

  // ── footer ──
  const footer = el(doc, 'div', 'page-footer');
  appendContactItems(footer, config);
  mount.append(footer);

  // kleine Versionszeile im grauen Footer-Band (wie die Hauptwebsite) —
  // dieselbe Quelle wie die PDF-Fußzeile: __APP_VERSION__
  // (dev = package.json, Release = Git-Tag)
  const versionLine = el(doc, 'div', 'page-version');
  const versionLink = el(doc, 'a', undefined, `codierauftrag V${__APP_VERSION__}`) as HTMLAnchorElement;
  versionLink.href = 'https://github.com/adfcdu/codierauftrag';
  versionLink.target = '_blank';
  versionLink.rel = 'noopener';
  versionLine.append(versionLink);
  // Fehlerbericht direkt neben der Version: mailto:-Link, der eine E-Mail mit
  // den Formulareingaben (ohne Vor-/Nachname und Hausnummer), Version und
  // Seiten-URL entwirft. Empfänger ist FEHLER_EMAIL_ADRESSE (unabhängig vom
  // allgemeinen Kontakt), ohne Konfiguration die Projektadresse. Abschaltbar
  // über ZEIGE_FEHLER_EMAIL=false. Der href wird bei jeder Eingabe neu gesetzt
  // (resolve.ts → refreshDisplay).
  if (config.zeigeFehlerEmail) {
    const separator = el(doc, 'span', 'page-version-sep', '\u00b7');
    separator.setAttribute('aria-hidden', 'true');
    const mailLink = el(doc, 'a', undefined, 'Fehler per E-Mail melden') as HTMLAnchorElement;
    mailLink.id = 'fehlerMail';
    mailLink.href = errorMailHref(doc, readForm(doc));
    versionLine.append(separator, mailLink);
  }
  footer.append(versionLine);

  return { form, genPdf, price, priceNote, einBox, einCode, einCodeText, datalistOrt, datalistStrasse, bikes };
}
