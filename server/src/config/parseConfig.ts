/**
 * Startup guard + warnings.
 * Called once at boot in app.ts, before anything uses dates (the guard applies TZ).
 * All keys are validated and all errors aggregated.
 */

export interface ParsedConfig {
  // instance
  kreisVerband: string;
  logoText: string;
  kvWebUrl: string;
  serverBasisUrl: string; // '' = unused
  ortInitial: string; // '' = unset
  datenschutzUrl: string; // default: local impressum_datenschutz.html
  zeigeAkku: boolean;
  zeigeCarbonRahmen: boolean;
  codierNadelmarkierung: boolean;
  codierGravurmarkierung: boolean;
  codierKlebecodierung: boolean;
  zeigeEmail: boolean;
  emailAdresse: string;
  zeigeFehlerEmail: boolean; // false = Fehlerbericht-Link ausgeblendet
  fehlerEmailAdresse: string; // default: DEFAULT_FEHLER_EMAIL_ADRESSE
  zeigeTelefon: boolean;
  telefonNummer: string;
  zeigePreise: boolean;
  preisMitglied: number;
  preisNichtMitglied: number;
  preisAnhaengerMitglied: number;
  preisAnhaengerNichtMitglied: number;
  aufpreisAkkuMitglied: number;
  aufpreisAkkuNichtMitglied: number;
  etikettenAnzahl: number; // Sicherheitsetiketten included in the sticker base price
  zeigeUmsatzsteuer: boolean;
  umsatzsteuerProzent: number; // 0 when off
  zeigeBarzahlung: boolean;
  zeigeKartenzahlung: boolean;
  zeigeEigentumsnachweis: boolean;
  pdfNurEineSeite: boolean;
  zeigeCodierungBuchen: boolean;
  codierungBuchenUrl: string;
  zeigeCodierungInfo: boolean;
  codierungInfoUrl: string;
  banner1Text: string; // '' = Banner ausgeblendet
  banner2Text: string; // '' = Banner ausgeblendet
  banner3Text: string; // '' = Banner ausgeblendet
  banner1Url: string; // '' = Banner ist kein Link
  banner2Url: string; // '' = Banner ist kein Link
  banner3Url: string; // '' = Banner ist kein Link
  barcodeTyp: 'code128' | 'code39' | 'code39ext' | 'qr';
  includeBarcodeCheck: boolean; // true iff C39E+
  umlauteImBarcode: boolean;
  inklusiveJahr: boolean;
  // infra
  port: number;
  zeitzone: string; // validated IANA name
  codeSource: 'upstream' | 'api'; // toggle: legacy HTML scraping vs. new JSON API
  upstreamUrls: string[]; // primary first (used when codeSource='upstream')
  apiUrl: string; // '' when codeSource='upstream'; required when codeSource='api'
  cacheEnabled: boolean;
  cacheDbPath: string;
  cacheMaxAgeDays: number;
  cacheTypoDays: number;
  cachePurgeMaxAgeDays: number;
  cachePurgeIntervalHours: number;
  breakerFailureThreshold: number;
  breakerCooldownMs: number;
  rateLimitPerMinute: number; // 0 = off
  rateLimitPerHour: number; // 0 = off
  upstreamBudgetPerDay: number; // 0 = off; persisted, counts real upstream calls
}

export interface ConfigError {
  key: string;
  reason: string; // German
}

export interface ConfigWarning {
  key: string;
  reason: string; // German
}

export type ParseConfigResult =
  | { config: ParsedConfig; warnings: ConfigWarning[] }
  | { errors: ConfigError[] };

/** Fallback recipient of „Fehler per E-Mail melden“ when FEHLER_EMAIL_ADRESSE
 *  is unset: the project's GitHub noreply address, so reports reach the
 *  maintainer even on instances that configure no error address. */
export const DEFAULT_FEHLER_EMAIL_ADRESSE = '175566747+adfcdu@users.noreply.github.com';

export function parseConfig(env: Record<string, string | undefined>): ParseConfigResult {
  const errors: ConfigError[] = [];
  const warnings: ConfigWarning[] = [];

  const raw = (key: string): string | undefined => env[key];
  const isUnset = (key: string): boolean => {
    const v = env[key];
    return v === undefined || v.trim() === '';
  };

  const err = (key: string, reason: string): void => {
    errors.push({ key, reason });
  };

  // ── Booleans first (a false toggle suppresses the dependent-key requirement) ──

  function bool(key: string, def: boolean): boolean {
    if (isUnset(key)) return def;
    const v = raw(key)!.trim();
    if (v === 'true') return true;
    if (v === 'false') return false;
    if (/^(ja|nein)$/i.test(v)) {
      err(
        key,
        `muss 'true' oder 'false' sein ('${v}' stammt noch aus der config.ini — bitte zu 'true'/'false' migrieren)`,
      );
    } else {
      err(key, `muss 'true' oder 'false' sein`);
    }
    return def;
  }

  const zeigeAkku = bool('ZEIGE_AKKU', true);
  const zeigeCarbonRahmen = bool('ZEIGE_CARBONRAHMEN', true);
  const codierNadelmarkierung = bool('CODIER_NADELMARKIERUNG', true);
  const codierGravurmarkierung = bool('CODIER_GRAVURMARKIERUNG', false);
  const codierKlebecodierung = bool('CODIER_KLEBECODIERUNG', true);

  // Mindestens eine Rahmen-Methode muss angeboten werden — ohne Nadel- und
  // Gravurmarkierung gäbe es keinen Verfahrens-Text für Aluminium-/Stahlrahmen
  // (die Klebecodierung deckt nur Carbon-Rahmen und Akkus ab). bool() liefert
  // im Fehlerfall den Default zurück, deshalb kaskadiert diese Regel nicht.
  if (!codierNadelmarkierung && !codierGravurmarkierung) {
    err(
      'CODIER_NADELMARKIERUNG',
      `muss true sein, wenn CODIER_GRAVURMARKIERUNG=false ist (mindestens eine Rahmen-Methode erforderlich)`,
    );
  }
  const zeigeEmail = bool('ZEIGE_EMAIL', false);
  const zeigeFehlerEmail = bool('ZEIGE_FEHLER_EMAIL', true);
  const zeigeTelefon = bool('ZEIGE_TELEFON', false);
  const zeigePreise = bool('PREISE_ANZEIGEN', false);
  const zeigeUmsatzsteuerRaw = bool('ZEIGE_UMSATZSTEUER', false);
  const zeigeBarzahlung = bool('ZEIGE_BARZAHLUNG', false);
  const zeigeKartenzahlung = bool('ZEIGE_KARTENZAHLUNG', false);
  const zeigeEigentumsnachweis = bool('ZEIGE_EIGENTUMSNACHWEIS', true);
  const pdfNurEineSeite = bool('PDF_NUR_EINE_SEITE', false);
  const zeigeCodierungBuchen = bool('ZEIGE_CODIERUNG_BUCHEN', false);
  const zeigeCodierungInfo = bool('ZEIGE_CODIERUNG_INFO', false);
  const umlauteImBarcode = bool('UMLAUTE_IM_BARCODE', true);
  const inklusiveJahr = bool('INKLUSIVE_JAHR', true);
  const cacheEnabled = bool('CACHE_ENABLED', true);

  // ── German decimals ──

  function decimal(key: string): number | undefined {
    if (isUnset(key)) return undefined;
    const v = raw(key)!.trim();
    if (!/^\d+([.,]\d+)?$/.test(v)) {
      err(key, `muss eine Dezimalzahl sein (z. B. 12,50)`);
      return undefined;
    }
    return Number(v.replace(',', '.'));
  }

  // ── URLs ──

  function url(key: string): string | undefined {
    if (isUnset(key)) return undefined;
    const v = raw(key)!.trim();
    let parsed: URL;
    try {
      parsed = new URL(v);
    } catch {
      err(key, `muss eine gültige http(s)-URL sein`);
      return undefined;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      err(key, `muss eine gültige http(s)-URL sein`);
      return undefined;
    }
    return v;
  }

  // ── Instance keys ──

  function name(key: string): string {
    if (isUnset(key)) {
      err(key, `darf nicht leer sein`);
      return '';
    }
    const v = raw(key)!.trim();
    if (!/^[A-Za-zäöüÄÖÜß\-\/ ]+$/.test(v)) {
      err(key, `darf nur Buchstaben (inkl. Umlaute und ß), Leerzeichen, - und / enthalten`);
      return '';
    }
    return v;
  }

  const kreisVerband = name('KREIS_VERBAND');
  const logoText = name('LOGO_TEXT');

  if (isUnset('KV_WEB_URL')) err('KV_WEB_URL', `darf nicht leer sein`);
  const kvWebUrl = url('KV_WEB_URL') ?? '';

  let serverBasisUrl = '';
  if (!isUnset('SERVER_BASIS_URL')) {
    const v = raw('SERVER_BASIS_URL')!.trim();
    const trimmed = v.replace(/\/+$/, '');
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      parsed = null as unknown as URL;
    }
    if (!parsed || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) {
      err('SERVER_BASIS_URL', `muss eine gültige http(s)-URL sein`);
    } else if (parsed.pathname !== '/') {
      err('SERVER_BASIS_URL', `erwartet z. B. https://example.invalid, ohne Pfad`);
    } else {
      serverBasisUrl = trimmed;
    }
  }

  let ortInitial = '';
  if (!isUnset('ORT_INITIAL')) {
    const v = raw('ORT_INITIAL')!.trim();
    if (!/^[A-ZÄÖÜ][a-zäöüßA-ZÄÖÜ'\.\- ]*[a-zäöüßA-ZÄÖÜ]$/.test(v)) {
      err('ORT_INITIAL', `muss mit einem Großbuchstaben beginnen und mit einem Buchstaben enden`);
    } else {
      ortInitial = v;
    }
  }

  let datenschutzUrl = 'impressum_datenschutz.html';
  if (!isUnset('DATENSCHUTZ_URL')) {
    const v = raw('DATENSCHUTZ_URL')!.trim();
    if (/^https?:\/\//.test(v) || v.includes('://')) {
      const u = url('DATENSCHUTZ_URL');
      if (u !== undefined) datenschutzUrl = u;
    } else {
      datenschutzUrl = v; // local page path (e.g. the default impressum_datenschutz.html)
    }
  }

  // Gespeichert wird der bloße Anzeigewert; die mailto:-Links bauen Client und
  // Fehlerseite selbst daraus. Ein mitkopiertes Präfix ist ein Konfigurations-
  // fehler — sonst entstünde stillschweigend ein mailto:mailto:-Link.
  function email(key: string): string | undefined {
    if (isUnset(key)) return undefined;
    const v = raw(key)!.trim();
    if (/^mailto:/i.test(v)) {
      err(key, `darf kein mailto:-Präfix enthalten (nur die Adresse)`);
      return undefined;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
      err(key, `ist keine gültige E-Mail-Adresse`);
      return undefined;
    }
    return v;
  }

  const emailAdresse = email('EMAIL_ADRESSE') ?? '';
  if (isUnset('EMAIL_ADRESSE') && zeigeEmail) {
    err('EMAIL_ADRESSE', `darf nicht leer sein, wenn ZEIGE_EMAIL=true`);
  }

  // Empfänger des Fehlerberichts („Fehler per E-Mail melden“) — bewusst
  // getrennt von EMAIL_ADRESSE: der Bericht geht oft an eine andere Stelle als
  // der allgemeine Kontakt. Ohne FEHLER_EMAIL_ADRESSE greift die Projektadresse,
  // damit der Link nie ohne Empfänger dasteht.
  const fehlerEmailAdresse = email('FEHLER_EMAIL_ADRESSE') ?? DEFAULT_FEHLER_EMAIL_ADRESSE;

  // Wie bei der E-Mail: nur die Nummer, den tel:-Link bauen Client und
  // Fehlerseite selbst (ohne Leerzeichen im URI).
  let telefonNummer = '';
  if (!isUnset('TELEFON_NUMMER')) {
    const v = raw('TELEFON_NUMMER')!.trim();
    if (/^tel:/i.test(v)) {
      err('TELEFON_NUMMER', `darf kein tel:-Präfix enthalten (nur die Nummer)`);
    } else if (!/^[\d\s+\/().-]+$/.test(v)) {
      err('TELEFON_NUMMER', `darf nur Ziffern, Leerzeichen und + / ( ) . - enthalten`);
    } else {
      telefonNummer = v;
    }
  } else if (zeigeTelefon) {
    err('TELEFON_NUMMER', `darf nicht leer sein, wenn ZEIGE_TELEFON=true`);
  }

  // Prices: all six required iff PREISE_ANZEIGEN=true; format-validated even when unused.
  const priceKeys = [
    'PREIS_MITGLIED',
    'PREIS_NICHT_MITGLIED',
    'PREIS_ANHAENGER_MITGLIED',
    'PREIS_ANHAENGER_NICHT_MITGLIED',
    'AUFPREIS_AKKU_MITGLIED',
    'AUFPREIS_AKKU_NICHT_MITGLIED',
  ] as const;
  const prices: Record<string, number> = {};
  for (const key of priceKeys) {
    const value = decimal(key);
    if (value === undefined && zeigePreise) {
      err(key, `darf nicht leer sein, wenn PREISE_ANZEIGEN=true`);
    }
    prices[key] = value ?? 0;
  }

  // Anzahl der Sicherheitsetiketten, die im Etikettengrundpreis enthalten sind
  // (Standard 2). Reine Anzeige- und Rechengröße: der Grundpreis bleibt
  // derselbe, jedes weitere Etikett kostet die Hälfte davon.
  let etikettenAnzahl = integer('ETIKETTEN_ANZAHL');
  if (etikettenAnzahl === undefined) etikettenAnzahl = 2;
  else if (etikettenAnzahl < 1 || etikettenAnzahl > 10) {
    err('ETIKETTEN_ANZAHL', `muss zwischen 1 und 10 liegen`);
  }

  // VAT: 'true' without prices → silent degradation + boot warning.
  let zeigeUmsatzsteuer = false;
  let umsatzsteuerProzent = 0;
  if (!zeigePreise && zeigeUmsatzsteuerRaw) {
    warnings.push({
      key: 'ZEIGE_UMSATZSTEUER=true ohne PREISE_ANZEIGEN=true',
      reason: `Umsatzsteuer wird nicht angezeigt`,
    });
  } else if (zeigePreise && zeigeUmsatzsteuerRaw) {
    zeigeUmsatzsteuer = true;
    const pct = decimal('UMSATZSTEUER_PROZENT');
    if (pct === undefined) {
      err('UMSATZSTEUER_PROZENT', `darf nicht leer sein, wenn ZEIGE_UMSATZSTEUER=true`);
    } else if (pct < 0 || pct > 100) {
      err('UMSATZSTEUER_PROZENT', `muss zwischen 0 und 100 liegen`);
    } else {
      umsatzsteuerProzent = pct;
    }
  } else {
    decimal('UMSATZSTEUER_PROZENT'); // format-only validation when unused
  }

  let codierungBuchenUrl = '';
  if (zeigeCodierungBuchen) {
    if (isUnset('CODIERUNG_BUCHEN_URL')) {
      err('CODIERUNG_BUCHEN_URL', `darf nicht leer sein, wenn ZEIGE_CODIERUNG_BUCHEN=true`);
    } else {
      codierungBuchenUrl = url('CODIERUNG_BUCHEN_URL') ?? '';
    }
  }

  let codierungInfoUrl = '';
  if (zeigeCodierungInfo) {
    if (isUnset('CODIERUNG_INFO_URL')) {
      err('CODIERUNG_INFO_URL', `darf nicht leer sein, wenn ZEIGE_CODIERUNG_INFO=true`);
    } else {
      codierungInfoUrl = url('CODIERUNG_INFO_URL') ?? '';
    }
  }

  // Hinweis-Banner: leer (oder unset) = ausgeblendet; sonst Text mit Längenlimit.
  function bannerText(key: string): string {
    if (isUnset(key)) return '';
    const v = raw(key)!.trim();
    if (v.length > 300) {
      err(key, `darf höchstens 300 Zeichen lang sein`);
      return '';
    }
    return v;
  }
  const banner1Text = bannerText('BANNER_1_TEXT');
  const banner2Text = bannerText('BANNER_2_TEXT');
  const banner3Text = bannerText('BANNER_3_TEXT');

  // Optionale Link-Ziele: nur https; ohne zugehörigen Text wirkungslos (Warnung).
  function bannerUrl(key: string, textKey: string, text: string): string {
    if (isUnset(key)) return '';
    const v = raw(key)!.trim();
    let parsed: URL;
    try {
      parsed = new URL(v);
    } catch {
      parsed = null as unknown as URL;
    }
    if (!parsed || parsed.protocol !== 'https:') {
      err(key, `muss eine gültige https-URL sein`);
      return '';
    }
    if (text === '') {
      warnings.push({
        key: `${key} ohne ${textKey}`,
        reason: `das Banner wird nicht angezeigt — der Link ist wirkungslos`,
      });
    }
    return v;
  }
  const banner1Url = bannerUrl('BANNER_1_URL', 'BANNER_1_TEXT', banner1Text);
  const banner2Url = bannerUrl('BANNER_2_URL', 'BANNER_2_TEXT', banner2Text);
  const banner3Url = bannerUrl('BANNER_3_URL', 'BANNER_3_TEXT', banner3Text);

  // Barcode type → bwip-js bcid.
  let barcodeTyp: ParsedConfig['barcodeTyp'] = 'code128';
  let includeBarcodeCheck = false;
  if (!isUnset('BARCODE_TYP')) {
    const v = raw('BARCODE_TYP')!.trim().toUpperCase();
    if (v === 'C128' || v === 'CODE128' || v === 'C128B') {
      barcodeTyp = 'code128';
    } else if (v === 'CODE39') {
      barcodeTyp = 'code39';
    } else if (v === 'C39E' || v === 'CODE39EXT') {
      barcodeTyp = 'code39ext';
    } else if (v === 'C39E+') {
      barcodeTyp = 'code39ext';
      includeBarcodeCheck = true;
    } else if (v === 'QR') {
      barcodeTyp = 'qr';
    } else if (v === 'C128A') {
      err('BARCODE_TYP', `C128A wird nicht mehr unterstützt — bitte CODE128 verwenden.`);
    } else if (v === 'C39+') {
      err('BARCODE_TYP', `C39+ wird nicht mehr unterstützt — bitte CODE39EXT verwenden.`);
    } else {
      err('BARCODE_TYP', `muss CODE128, CODE39, CODE39EXT oder QR sein`);
    }
  }

  // ── Infra keys ──

  function integer(key: string): number | undefined {
    if (isUnset(key)) return undefined;
    const v = raw(key)!.trim();
    if (!/^\d+$/.test(v)) {
      err(key, `muss eine ganze Zahl sein`);
      return undefined;
    }
    return Number(v);
  }

  let port = integer('PORT');
  if (port === undefined) port = 8080;
  else if (port < 1 || port > 65535) err('PORT', `muss zwischen 1 und 65535 liegen`);

  let zeitzone = 'Europe/Berlin';
  if (!isUnset('TZ')) {
    const v = raw('TZ')!.trim();
    try {
      new Intl.DateTimeFormat('de-DE', { timeZone: v });
      zeitzone = v;
    } catch {
      err('TZ', `muss eine gültige Zeitzone sein (z. B. Europe/Berlin)`);
    }
  }

  // CODE_SOURCE: 'upstream' (default, legacy HTML scraping) or 'api' (new JSON API)
  let codeSource: ParsedConfig['codeSource'] = 'upstream';
  if (!isUnset('CODE_SOURCE')) {
    const v = raw('CODE_SOURCE')!.trim().toLowerCase();
    if (v === 'upstream' || v === 'api') {
      codeSource = v;
    } else {
      err('CODE_SOURCE', `muss 'upstream' oder 'api' sein`);
    }
  }

  let upstreamUrls = ['https://fa-technik-adfc.de/fein', 'https://codierung.adfc-hessen.de/code/ein'];
  if (!isUnset('UPSTREAM_URLS')) {
    const list = raw('UPSTREAM_URLS')!
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s !== '');
    const valid = list.length > 0 && list.every((u) => {
      try {
        const p = new URL(u);
        return p.protocol === 'http:' || p.protocol === 'https:';
      } catch {
        return false;
      }
    });
    if (valid) {
      upstreamUrls = list;
    } else {
      err('UPSTREAM_URLS', `muss eine Komma-Liste gültiger http(s)-URLs sein`);
    }
  }

  // API_URL: required when CODE_SOURCE=api, ignored otherwise
  let apiUrl = '';
  if (codeSource === 'api') {
    if (isUnset('API_URL')) {
      err('API_URL', `darf nicht leer sein, wenn CODE_SOURCE=api`);
    } else {
      apiUrl = url('API_URL') ?? '';
    }
  } else if (!isUnset('API_URL')) {
    // format-validate even when unused
    url('API_URL');
  }

  let cacheDbPath = '/data/codierauftrag-cache.sqlite';
  if (!isUnset('CACHE_DB_PATH')) cacheDbPath = raw('CACHE_DB_PATH')!.trim();

  let cacheMaxAgeDays = integer('CACHE_MAX_AGE_DAYS');
  if (cacheMaxAgeDays === undefined) cacheMaxAgeDays = 90;
  else if (cacheMaxAgeDays < 1) err('CACHE_MAX_AGE_DAYS', `muss 1 oder größer sein`);

  let cacheTypoDays = integer('CACHE_TYPO_DAYS');
  if (cacheTypoDays === undefined) cacheTypoDays = 90;
  else if (cacheTypoDays < 1) err('CACHE_TYPO_DAYS', `muss 1 oder größer sein`);

  let cachePurgeMaxAgeDays = integer('CACHE_PURGE_MAX_AGE_DAYS');
  if (cachePurgeMaxAgeDays === undefined) cachePurgeMaxAgeDays = 365;
  else if (cachePurgeMaxAgeDays < 1) err('CACHE_PURGE_MAX_AGE_DAYS', `muss 1 oder größer sein`);

  let cachePurgeIntervalHours = integer('CACHE_PURGE_INTERVAL_HOURS');
  if (cachePurgeIntervalHours === undefined) cachePurgeIntervalHours = 720;
  else if (cachePurgeIntervalHours < 1) err('CACHE_PURGE_INTERVAL_HOURS', `muss 1 oder größer sein`);

  let breakerFailureThreshold = integer('BREAKER_FAILURE_THRESHOLD');
  if (breakerFailureThreshold === undefined) breakerFailureThreshold = 5;
  else if (breakerFailureThreshold < 1) err('BREAKER_FAILURE_THRESHOLD', `muss 1 oder größer sein`);
  let breakerCooldownMs = integer('BREAKER_COOLDOWN_MS');
  if (breakerCooldownMs === undefined) breakerCooldownMs = 60_000;
  else if (breakerCooldownMs < 1) err('BREAKER_COOLDOWN_MS', `muss 1 oder größer sein`);

  // Cache-knob ordering rules — evaluated after both sides parse as integers.
  if (
    errors.every((e) => e.key !== 'CACHE_MAX_AGE_DAYS' && e.key !== 'CACHE_PURGE_MAX_AGE_DAYS') &&
    cachePurgeMaxAgeDays <= cacheMaxAgeDays
  ) {
    err(
      'CACHE_PURGE_MAX_AGE_DAYS',
      `CACHE_PURGE_MAX_AGE_DAYS muss deutlich über CACHE_MAX_AGE_DAYS liegen, sonst entfällt der Ausfalls-Fallback`,
    );
  }
  if (
    errors.every((e) => e.key !== 'CACHE_TYPO_DAYS' && e.key !== 'CACHE_PURGE_MAX_AGE_DAYS') &&
    cacheTypoDays > cachePurgeMaxAgeDays
  ) {
    err('CACHE_TYPO_DAYS', `muss kleiner oder gleich CACHE_PURGE_MAX_AGE_DAYS sein`);
  }

  let rateLimitPerMinute = integer('RATE_LIMIT_PER_MINUTE');
  if (rateLimitPerMinute === undefined) rateLimitPerMinute = 10;

  let rateLimitPerHour = integer('RATE_LIMIT_PER_HOUR');
  if (rateLimitPerHour === undefined) rateLimitPerHour = 100;
  else if (rateLimitPerHour > 0 && rateLimitPerMinute > 0 && rateLimitPerHour < rateLimitPerMinute) {
    warnings.push({
      key: 'RATE_LIMIT_PER_HOUR',
      reason: `liegt unter RATE_LIMIT_PER_MINUTE, das Minutenfenster ist damit wirkungslos`,
    });
  }

  let upstreamBudgetPerDay = integer('UPSTREAM_BUDGET_PER_DAY');
  if (upstreamBudgetPerDay === undefined) upstreamBudgetPerDay = 200;

  if (errors.length > 0) {
    errors.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    return { errors };
  }

  // Apply TZ before returning — the guard runs first in app.ts, before any date use.
  process.env.TZ = zeitzone;

  const config: ParsedConfig = {
    kreisVerband,
    logoText,
    kvWebUrl,
    serverBasisUrl,
    ortInitial,
    datenschutzUrl,
    zeigeAkku,
    zeigeCarbonRahmen,
    codierNadelmarkierung,
    codierGravurmarkierung,
    codierKlebecodierung,
    zeigeEmail,
    emailAdresse,
    zeigeFehlerEmail,
    fehlerEmailAdresse,
    zeigeTelefon,
    telefonNummer,
    zeigePreise,
    preisMitglied: prices['PREIS_MITGLIED'],
    preisNichtMitglied: prices['PREIS_NICHT_MITGLIED'],
    preisAnhaengerMitglied: prices['PREIS_ANHAENGER_MITGLIED'],
    preisAnhaengerNichtMitglied: prices['PREIS_ANHAENGER_NICHT_MITGLIED'],
    aufpreisAkkuMitglied: prices['AUFPREIS_AKKU_MITGLIED'],
    aufpreisAkkuNichtMitglied: prices['AUFPREIS_AKKU_NICHT_MITGLIED'],
    etikettenAnzahl,
    zeigeUmsatzsteuer,
    umsatzsteuerProzent,
    zeigeBarzahlung,
    zeigeKartenzahlung,
    zeigeEigentumsnachweis,
    pdfNurEineSeite,
    zeigeCodierungBuchen,
    codierungBuchenUrl,
    zeigeCodierungInfo,
    codierungInfoUrl,
    banner1Text,
    banner2Text,
    banner3Text,
    banner1Url,
    banner2Url,
    banner3Url,
    barcodeTyp,
    includeBarcodeCheck,
    umlauteImBarcode,
    inklusiveJahr,
    port,
    zeitzone,
    codeSource,
    upstreamUrls,
    apiUrl,
    cacheEnabled,
    cacheDbPath,
    cacheMaxAgeDays,
    cacheTypoDays,
    cachePurgeMaxAgeDays,
    cachePurgeIntervalHours,
    breakerFailureThreshold,
    breakerCooldownMs,
    rateLimitPerMinute,
    rateLimitPerHour,
    upstreamBudgetPerDay,
  };

  return { config, warnings };
}

/** Boot output lines for guard errors (German, one per line, sorted by key). */
export function formatConfigErrors(errors: ConfigError[]): string[] {
  return errors.map((e) => `Konfigurationsfehler: ${e.key} — ${e.reason}`);
}

/** Boot output lines for warnings (non-fatal). */
export function formatConfigWarnings(warnings: ConfigWarning[]): string[] {
  return warnings.map((w) => `Warnung: ${w.key} — ${w.reason}`);
}
