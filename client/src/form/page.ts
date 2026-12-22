/**
 * Page builders — header, instructions, checklist, form, EIN box, price line,
 * footer. All user-facing texts verbatim. Safe DOM APIs only — no innerHTML
 * with data.
 */

import type { AppConfig } from '../configTypes.js';
import { errorMailHref } from '../errorMail.js';
import { MAX_RAHMENNUMMERN, readForm } from '../values.js';
import type { RahmennummerEntry } from '../values.js';
import { attachCombobox, syncComboArrows } from './combobox.js';

export const TYP_LIST = [
  'Citybike',
  'Dreirad',
  'Faltrad',
  'Hollandrad',
  'Lastenrad',
  'Liegerad',
  'MTB',
  'Rennrad',
  'Sportrad',
  'Trekkingrad',
];

export const ART_LIST = ['Damenrad', 'Herrenrad', 'Jugendrad', 'Kinderrad', 'Mixed'];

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

/** Positions of the frame number (drop-down list). */
export const NR_POS_LIST = [
  'Pletscherplatte',
  'Sattelrohr',
  'Steuerrohr',
  'Tretlager (unten)',
  'Vorderrohr',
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
  },
): HTMLDivElement {
  const wrap = el(doc, 'div', 'input-text');
  const label = el(doc, 'label', opts.required ? 'required' : undefined, opts.label) as HTMLLabelElement;
  wrap.append(label);
  const input = el(doc, 'input') as HTMLInputElement;
  input.id = opts.id;
  input.name = opts.id;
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
 *  .checked); the whole label row is the touch target. */
function checkboxField(doc: Document, id: string, label: string): HTMLDivElement {
  const wrap = el(doc, 'div', 'input-check');
  const lab = el(doc, 'label', 'toggle') as HTMLLabelElement;
  lab.htmlFor = id;
  const input = el(doc, 'input') as HTMLInputElement;
  input.type = 'checkbox';
  input.id = id;
  input.name = id;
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
  einCells: Record<'kz' | 'ags' | 'str' | 'hs' | 'ini' | 'jahr', HTMLTableCellElement>;
  datalistOrt: HTMLDataListElement;
  datalistStrasse: HTMLDataListElement;
  rahmennummern: RahmennummerRows;
}

/** Controller for the dynamic frame-number rows (built inside buildPage).
 *  Rows are `.rahmennummer-row` wrappers whose cells participate directly in
 *  the form grid (CSS: display: contents). */
export interface RahmennummerRows {
  /** Append a row (optionally prefilled); returns the row element, or null
   *  when MAX_RAHMENNUMMERN is reached. */
  addRow(entry?: RahmennummerEntry): HTMLElement | null;
  /** Remove a row element — never the first row, never below one row. */
  removeRow(row: HTMLElement): void;
  /** Rebuild all rows from entries (QR prefill), capped at MAX_RAHMENNUMMERN;
   *  always leaves at least one row. */
  setRows(entries: RahmennummerEntry[]): void;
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
  steps.append(
    step(stepIcon('icon-download', 'Download'), el(doc, 'p', undefined, 'PDF-Datei herunterladen')),
  );
  const printP = el(doc, 'p', undefined, 'PDF-Datei wenn möglich ausdrucken');
  if (!config.pdfNurEineSeite) {
    printP.append(doc.createTextNode(' '));
    printP.append(el(doc, 'em', undefined, '(auf zwei Blätter)'));
  }
  steps.append(step(stepIcon('icon-print', 'Ausdrucken'), printP));

  const checklistCard = instructionCard('Zum Codierungstermin bringen Sie folgendes mit:');
  const checklistWrap = checklistCard.body;
  const ul = el(doc, 'ul', 'checklist');
  for (const item of [
    'Das zu codierende Fahrrad oder Anhänger',
    'Nachweis des rechtmäßigen Erwerbs (z. B. Kaufbeleg oder Rechnung)',
    'Identitätsnachweis (Personalausweis, Führerschein oder Reisepass mit Meldebescheinigung)',
    'Ggf. Bestätigung des Eigentümers, wenn das Rad durch eine andere Person vorgeführt wird',
    'Als ADFC-Mitglied Ihren Mitgliedsausweis',
  ]) {
    ul.append(el(doc, 'li', undefined, item));
  }
  const lastLi = el(doc, 'li');
  lastLi.append(doc.createTextNode('Den ausgefüllten Codierauftrag'));
  if (!config.pdfNurEineSeite) {
    lastLi.append(doc.createTextNode(' '));
    lastLi.append(el(doc, 'em', undefined, '(beide Blätter)'));
  }
  lastLi.append(doc.createTextNode(', ausgedruckt oder digital'));
  ul.append(lastLi);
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
    el(doc, 'br'),
    doc.createTextNode('Details: '),
  );
  const datenschutzLink = el(doc, 'a', undefined, 'Impressum und Datenschutz');
  datenschutzLink.href = config.datenschutzUrl;
  datenschutzLink.target = '_blank';
  datenschutzLink.rel = 'noopener';
  privacyNote.append(datenschutzLink);
  // Anzahl Gänge: Dropdown mit den Gangzahlen (eigene Combobox wie Radtyp und
  // Schaltung — der Pfeil zeigt die volle Liste, Tippen filtert sie)
  const anzGaenge = textField(doc, { id: 'anzGaenge', label: 'Anzahl Gänge', list: 'dl-gaenge' });
  // Kopfzeile: Überschrift links, Pflichtfeld-Legende rechts — als eigene
  // volle Rasterzeile, damit Legende und Überschrift garantiert gemeinsam
  // in einer Zeile liegen (siehe .form-head im CSS)
  const formHead = el(doc, 'div', 'form-head');
  formHead.append(el(doc, 'h2', undefined, 'Eigentümer*in'), el(doc, 'span', 'required-note', '* = Pflichtfeld'));
  form.append(privacyNote, formHead);
  form.append(
    textField(doc, { id: 'vorname', label: 'Vorname(n)', required: true, maxlength: MAX_LENGTHS['vorname']! }),
    textField(doc, { id: 'nachname', label: 'Nachname', required: true, maxlength: MAX_LENGTHS['nachname']! }),
    checkboxField(doc, 'mitglied', 'ADFC-Mitglied'),
    textField(doc, { id: 'ort', label: 'Ort', required: true, maxlength: MAX_LENGTHS['ort']!, list: 'dl-ort' }),
    textField(doc, { id: 'strasse', label: 'Straße', required: true, maxlength: MAX_LENGTHS['strasse']!, list: 'dl-strasse' }),
    textField(doc, { id: 'hausnr', label: 'Hausnummer', required: true, maxlength: MAX_LENGTHS['hausnr']! }),
    el(doc, 'h2', 'section-divider', 'Fahrrad/Anhänger'),
    // Toggle-Zeile direkt unter der Überschrift: Anhänger | Pedelec/E-Bike | Akku codieren.
    // Der Anhänger-Toggle ist unabhängig vom Radtyp (values.anhaenger ist die
    // eigene Quelle): bei aktiviertem Toggle wird das Radtyp-Feld deaktiviert
    // (dom.ts → syncBikeFields), Preis, PDF und Feldsperren hängen am Flag,
    // nicht am Typ-String.
    checkboxField(doc, 'anhaenger', 'Anhänger'),
    checkboxField(doc, 'ebike', 'Pedelec/E-Bike'),
    ...(config.zeigeAkku ? [checkboxField(doc, 'akku', 'Akku codieren')] : []),
    // Zeile: Marke | Modell | Farbe (row-start: Toggle-Zeile kann unvollständig sein)
    rowStart(textField(doc, { id: 'marke', label: 'Marke', maxlength: MAX_LENGTHS['marke']! })),
    textField(doc, { id: 'modell', label: 'Modell', maxlength: MAX_LENGTHS['modell']! }),
    textField(doc, { id: 'farbe', label: 'Farbe', maxlength: MAX_LENGTHS['farbe']! }),
    // Zeile: Radtyp | Radart | Carbon-Rahmen (Carbon-Rahmen nur bei
    // zeigeCarbonRahmen — ohne ihn bleibt die Zeile unvollständig; die
    // Schaltung-Zeile darunter beginnt dank row-start trotzdem in Spalte 1)
    textField(doc, { id: 'typ', label: 'Radtyp', maxlength: MAX_LENGTHS['typ']!, list: 'dl-typ' }),
    textField(doc, { id: 'art', label: 'Radart', maxlength: MAX_LENGTHS['art']!, list: 'dl-art' }),
    ...(config.zeigeCarbonRahmen ? [checkboxField(doc, 'carbonRahmen', 'Carbon-Rahmen')] : []),
    // Eigene Zeile: Schaltung | Anzahl Gänge (row-start als explizite Zeilengrenze)
    rowStart(textField(doc, { id: 'schaltung', label: 'Schaltung', maxlength: MAX_LENGTHS['schaltung']!, list: 'dl-schaltung' })),
    anzGaenge,
    // Die Rahmennummer-Zeilen folgen dynamisch unten (Rahmennummer-Controller),
    // direkt vor dem Download-Button.
  );

  const genPdf = el(doc, 'button') as HTMLButtonElement;
  genPdf.id = 'genPdf';
  genPdf.type = 'button';
  genPdf.disabled = true;
  genPdf.textContent = 'Codierauftrag herunterladen';
  form.append(genPdf);

  // ── dynamische Rahmennummer-Zeilen ──
  // Bis zu MAX_RAHMENNUMMERN Zeilen „Rahmennummer | Position Rahmennummer |
  // Aktionen“. Jede Zeile ist ein .rahmennummer-row-Wrapper (CSS:
  // display:contents — seine drei Zellen sind direkt Items des Formular-Grids
  // und fluchten so exakt mit den Spalten darüber); die erste Zelle trägt
  // row-start, damit die Zeile nach der zweispaltigen Schaltung/Gänge-Zeile
  // in Spalte 1 einer neuen Grid-Zeile beginnt. + steht in der letzten Zeile
  // (ab dem Limit deaktiviert), − in jeder Zeile ab der zweiten — die erste
  // Zeile bleibt immer stehen. Die Input-IDs bekommen einen fortlaufenden,
  // nie wiederverwendeten Suffix (die Combobox-Listen-IDs leiten sich davon
  // ab); gelesen werden die Werte über data-field innerhalb der Zeile
  // (values.ts → readRahmenNummern).
  let rowSeq = 0;
  const rahmenRows = (): HTMLElement[] =>
    Array.from(form.querySelectorAll<HTMLElement>('.rahmennummer-row'));

  const buildRahmenRow = (entry?: RahmennummerEntry): HTMLElement => {
    const seq = rowSeq++;
    const row = el(doc, 'div', 'rahmennummer-row');
    const nrField = textField(doc, {
      id: `rahmenNr-${seq}`,
      label: 'Rahmennummer',
      maxlength: MAX_LENGTHS['rahmenNr']!,
    });
    nrField.classList.add('row-start');
    (nrField.querySelector('input') as HTMLInputElement).dataset.field = 'rahmenNr';
    const posField = textField(doc, {
      id: `nrPos-${seq}`,
      label: 'Position Rahmennummer',
      maxlength: MAX_LENGTHS['nrPos']!,
      list: 'dl-nrpos',
    });
    const posInput = posField.querySelector('input') as HTMLInputElement;
    posInput.dataset.field = 'nrPos';
    const actions = el(doc, 'div', 'rahmennummer-actions');
    row.append(nrField, posField, actions);
    if (entry) {
      (nrField.querySelector('input') as HTMLInputElement).value = entry.rahmenNr;
      posInput.value = entry.nrPos;
    }
    return row;
  };

  /** +/− je nach Zeilenposition neu setzen (nach jedem Hinzufügen/Entfernen):
   *  − in jeder Zeile ab der zweiten, + nur in der letzten (ab dem Limit
   *  deaktiviert mit Hinweis). */
  const refreshRahmenActions = (): void => {
    const rows = rahmenRows();
    rows.forEach((row, i) => {
      const actions = row.querySelector<HTMLElement>('.rahmennummer-actions')!;
      actions.replaceChildren();
      if (i > 0) {
        const remove = el(doc, 'button', 'rahmennummer-remove', '−');
        remove.type = 'button';
        remove.setAttribute('aria-label', `Rahmennummer ${i + 1} entfernen`);
        remove.title = 'Zeile entfernen';
        actions.append(remove);
      }
      if (i === rows.length - 1) {
        const add = el(doc, 'button', 'rahmennummer-add', '+');
        add.type = 'button';
        add.disabled = rows.length >= MAX_RAHMENNUMMERN;
        add.setAttribute('aria-label', 'Weitere Rahmennummer hinzufügen');
        add.title = add.disabled
          ? `Maximal ${MAX_RAHMENNUMMERN} Rahmennummern`
          : 'Weitere Zeile hinzufügen';
        actions.append(add);
      }
    });
  };

  const addRahmenRow = (entry?: RahmennummerEntry): HTMLElement | null => {
    if (rahmenRows().length >= MAX_RAHMENNUMMERN) return null;
    const row = buildRahmenRow(entry);
    form.insertBefore(row, genPdf);
    refreshRahmenActions();
    return row;
  };

  const rahmennummern: RahmennummerRows = {
    addRow: addRahmenRow,
    removeRow(row) {
      const rows = rahmenRows();
      if (rows.length <= 1 || rows[0] === row) return; // die erste Zeile bleibt stehen
      row.remove();
      refreshRahmenActions();
    },
    setRows(entries) {
      for (const row of rahmenRows()) row.remove();
      const capped = entries.slice(0, MAX_RAHMENNUMMERN);
      if (capped.length === 0) addRahmenRow();
      else for (const entry of capped) addRahmenRow(entry);
    },
  };
  addRahmenRow(); // Initialzustand: eine leere Zeile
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

  // ── EIN box + price ──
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
  const table = el(doc, 'table', 'ein-data');
  const headRow = el(doc, 'tr');
  const dataRow = el(doc, 'tr');
  const einCells = {} as BuiltPage['einCells'];
  const columns: Array<['kz' | 'ags' | 'str' | 'hs' | 'ini' | 'jahr', string]> = [
    ['kz', 'Kennz'],
    ['ags', 'AGS'],
    ['str', 'Straße'],
    ['hs', 'HS'],
    ['ini', 'INI'],
  ];
  if (config.inklusiveJahr) columns.push(['jahr', 'Jahr']);
  for (const [key, title] of columns) {
    headRow.append(el(doc, 'th', undefined, title));
    const td = el(doc, 'td');
    einCells[key] = td as HTMLTableCellElement;
    dataRow.append(td);
  }
  table.append(headRow, dataRow);
  einStrip.append(table);
  einBody.append(einStrip);
  einBox.append(einLogo, einBody, einUrl);
  einBox.style.display = 'none';
  // EIN-Box in die Formular-Karte, unter dem Eigentümer*-in-Abschnitt
  // (vor dem Fahrrad/Anhänger-Trenner): die EIN setzt sich aus genau den
  // dort eingetragenen Daten zusammen — Resultat direkt am Ursprung.
  const divider = form.querySelector('h2.section-divider') as HTMLHeadingElement;
  form.insertBefore(einBox, divider);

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

  return { form, genPdf, price, priceNote, einBox, einCells, datalistOrt, datalistStrasse, rahmennummern };
}
