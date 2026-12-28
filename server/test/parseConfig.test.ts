import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FEHLER_EMAIL_ADRESSE,
  formatConfigErrors,
  formatConfigWarnings,
  parseConfig,
} from '../src/config/parseConfig.js';
import { envFixture } from './helpers/fixtures.js';

const vollstaendig = envFixture('kv-beispielstadt.env');

describe('parseConfig — valid fixtures', () => {
  it('accepts the generic full-key .env with no errors and no warnings', () => {
    const result = parseConfig(vollstaendig);
    expect('errors' in result).toBe(false);
    if ('errors' in result) return;
    expect(result.warnings).toEqual([]);
    const c = result.config;
    expect(c.kreisVerband).toBe('KV Beispielstadt');
    expect(c.logoText).toBe('Beispielstadt');
    expect(c.ortInitial).toBe('Beispielstadt');
    expect(c.zeigeAkku).toBe(true);
    expect(c.codierNadelmarkierung).toBe(true);
    expect(c.codierGravurmarkierung).toBe(false);
    expect(c.codierKlebecodierung).toBe(true);
    expect(c.zeigeEmail).toBe(true);
    expect(c.emailAdresse).toBe('codierung@beispielstadt.invalid'); // bloße Adresse, ohne mailto:
    expect(c.fehlerEmailAdresse).toBe('webmaster@beispielstadt.invalid'); // eigener Empfänger
    expect(c.zeigeFehlerEmail).toBe(true);
    expect(c.zeigeTelefon).toBe(true);
    expect(c.telefonNummer).toBe('0123 456789'); // bloße Nummer, ohne tel:
    expect(c.zeigePreise).toBe(true);
    expect(c.preisMitglied).toBe(5);
    expect(c.preisNichtMitglied).toBe(20);
    expect(c.aufpreisAkkuMitglied).toBe(2.5); // '2,5' → 2.5 (German decimal)
    expect(c.etikettenAnzahl).toBe(2); // Default, steht nicht im Fixture
    expect(c.zeigeUmsatzsteuer).toBe(false);
    expect(c.umsatzsteuerProzent).toBe(0);
    expect(c.zeigeBarzahlung).toBe(true);
    expect(c.zeigeKartenzahlung).toBe(false);
    expect(c.zeigeEigentumsnachweis).toBe(true); // Default, steht nicht im Fixture
    expect(c.pdfNurEineSeite).toBe(false);
    expect(c.zeigeCodierungBuchen).toBe(true);
    expect(c.banner1Text).toBe('Angebots-Hinweis 1');
    expect(c.banner2Text).toBe('Angebots-Hinweis 2');
    expect(c.banner3Text).toBe('Angebots-Hinweis 3');
    expect(c.banner1Url).toBe('https://beispielstadt.invalid/hinweis-1');
    expect(c.banner2Url).toBe('');
    expect(c.banner3Url).toBe('https://beispielstadt.invalid/hinweis-3');
    expect(c.barcodeTyp).toBe('code128');
    expect(c.includeBarcodeCheck).toBe(false);
    expect(c.umlauteImBarcode).toBe(false);
    expect(c.inklusiveJahr).toBe(true);
    expect(c.zeitzone).toBe('Europe/Berlin');
    expect(c.codeSource).toBe('upstream'); // default
    expect(c.apiUrl).toBe(''); // unused when codeSource=upstream
    expect(c.cacheMaxAgeDays).toBe(90);
    expect(c.cacheTypoDays).toBe(90);
    expect(c.cachePurgeMaxAgeDays).toBe(365);
    expect(c.cachePurgeIntervalHours).toBe(720);
    expect(c.rateLimitPerMinute).toBe(20);
    expect(c.rateLimitPerHour).toBe(200);
    expect(c.upstreamBudgetPerDay).toBe(200);
  });

  it('applies defaults on a minimal valid env', () => {
    const result = parseConfig(envFixture('minimal-valid.env'));
    expect('errors' in result).toBe(false);
    if ('errors' in result) return;
    const c = result.config;
    expect(c.zeigeAkku).toBe(true); // default true (01 table)
    expect(c.zeigeCarbonRahmen).toBe(true); // default true
    expect(c.codierNadelmarkierung).toBe(true); // default true
    expect(c.codierGravurmarkierung).toBe(false); // default false
    expect(c.codierKlebecodierung).toBe(true); // default true
    expect(c.inklusiveJahr).toBe(true);
    expect(c.port).toBe(8080);
    expect(c.zeitzone).toBe('Europe/Berlin'); // silent default
    expect(c.codeSource).toBe('upstream'); // default
    expect(c.apiUrl).toBe('');
    expect(c.upstreamUrls).toEqual([
      'https://fa-technik-adfc.de/fein',
      'https://codierung.adfc-hessen.de/code/ein',
    ]);
    expect(c.barcodeTyp).toBe('code128');
    expect(c.umlauteImBarcode).toBe(true); // default true (Latin-1 via FNC4 im Barcode)
    expect(c.banner1Text).toBe(''); // default: Banner ausgeblendet
    expect(c.banner2Text).toBe('');
    expect(c.banner3Text).toBe('');
    expect(c.banner1Url).toBe('');
    expect(c.banner2Url).toBe('');
    expect(c.banner3Url).toBe('');
    expect(c.serverBasisUrl).toBe('');
    expect(c.ortInitial).toBe('');
    expect(c.rateLimitPerMinute).toBe(10);
    expect(c.rateLimitPerHour).toBe(100);
    expect(c.upstreamBudgetPerDay).toBe(200);
  });

  it('sets process.env.TZ on success before returning', () => {
    const result = parseConfig({ ...envFixture('minimal-valid.env'), TZ: 'Europe/Berlin' });
    expect('errors' in result).toBe(false);
    expect(process.env.TZ).toBe('Europe/Berlin');
  });

  it('rejects a mailto:/tel: prefix in the contact values (the program builds the links)', () => {
    const base = envFixture('kv-beispielstadt.env');
    const result = parseConfig({
      ...base,
      EMAIL_ADRESSE: 'MAILTO:codierung@beispielstadt.invalid',
      FEHLER_EMAIL_ADRESSE: 'mailto:webmaster@beispielstadt.invalid',
      TELEFON_NUMMER: 'TEL:0123 456789',
    });
    expect('errors' in result).toBe(true);
    if (!('errors' in result)) return;
    expect(result.errors).toContainEqual({
      key: 'EMAIL_ADRESSE',
      reason: 'darf kein mailto:-Präfix enthalten (nur die Adresse)',
    });
    expect(result.errors).toContainEqual({
      key: 'FEHLER_EMAIL_ADRESSE',
      reason: 'darf kein mailto:-Präfix enthalten (nur die Adresse)',
    });
    expect(result.errors).toContainEqual({
      key: 'TELEFON_NUMMER',
      reason: 'darf kein tel:-Präfix enthalten (nur die Nummer)',
    });
  });

  it('FEHLER_EMAIL_ADRESSE falls back to the project address and is independent of ZEIGE_EMAIL', () => {
    const base = envFixture('minimal-valid.env');
    const unset = parseConfig(base);
    expect('errors' in unset).toBe(false);
    if ('errors' in unset) return;
    expect(unset.config.fehlerEmailAdresse).toBe(DEFAULT_FEHLER_EMAIL_ADRESSE);
    expect(unset.config.fehlerEmailAdresse).toBe('175566747+adfcdu@users.noreply.github.com');

    // Kontakt-E-Mail aus, Fehlerbericht an: kein Fehler, Adresse gesetzt
    const onlyErrorMail = parseConfig({ ...base, FEHLER_EMAIL_ADRESSE: 'webmaster@beispielstadt.invalid' });
    expect('errors' in onlyErrorMail).toBe(false);
    if ('errors' in onlyErrorMail) return;
    expect(onlyErrorMail.config.zeigeEmail).toBe(false);
    expect(onlyErrorMail.config.fehlerEmailAdresse).toBe('webmaster@beispielstadt.invalid');
  });

  it('ZEIGE_FEHLER_EMAIL defaults to true and can be switched off', () => {
    const base = envFixture('minimal-valid.env');
    const byDefault = parseConfig(base);
    expect('errors' in byDefault).toBe(false);
    if ('errors' in byDefault) return;
    expect(byDefault.config.zeigeFehlerEmail).toBe(true);

    const off = parseConfig({ ...base, ZEIGE_FEHLER_EMAIL: 'false' });
    expect('errors' in off).toBe(false);
    if ('errors' in off) return;
    expect(off.config.zeigeFehlerEmail).toBe(false);
    // der Empfänger bleibt konfiguriert — nur der Link entfällt
    expect(off.config.fehlerEmailAdresse).toBe(DEFAULT_FEHLER_EMAIL_ADRESSE);
  });

  it('rejects an invalid FEHLER_EMAIL_ADRESSE', () => {
    const base = envFixture('kv-beispielstadt.env');
    const result = parseConfig({ ...base, FEHLER_EMAIL_ADRESSE: 'webmaster(at)beispielstadt.invalid' });
    expect('errors' in result).toBe(true);
    if (!('errors' in result)) return;
    expect(result.errors).toContainEqual({
      key: 'FEHLER_EMAIL_ADRESSE',
      reason: 'ist keine gültige E-Mail-Adresse',
    });
  });

  it('rejects a foreign scheme in EMAIL_ADRESSE (nur die Adresse, kein Link)', () => {
    const base = envFixture('kv-beispielstadt.env');
    const result = parseConfig({ ...base, EMAIL_ADRESSE: 'https://beispielstadt.invalid' });
    expect('errors' in result).toBe(true);
  });

  it('accepts ZEIGE_EIGENTUMSNACHWEIS=false (das Kästchen entfällt im PDF)', () => {
    const base = envFixture('kv-beispielstadt.env');
    const result = parseConfig({ ...base, ZEIGE_EIGENTUMSNACHWEIS: 'false' });
    expect('errors' in result).toBe(false);
    if ('errors' in result) return;
    expect(result.config.zeigeEigentumsnachweis).toBe(false);
  });

  it('CODIER_*: at least one frame method required, custom combinations accepted', () => {
    const base = envFixture('minimal-valid.env');

    // weder Nadel- noch Gravurmarkierung → Fehler (kein Verfahrens-Text für Alu/Stahl)
    const none = parseConfig({
      ...base,
      CODIER_NADELMARKIERUNG: 'false',
      CODIER_GRAVURMARKIERUNG: 'false',
    });
    expect('errors' in none).toBe(true);
    if (!('errors' in none)) return;
    expect(none.errors).toContainEqual({
      key: 'CODIER_NADELMARKIERUNG',
      reason:
        'muss true sein, wenn CODIER_GRAVURMARKIERUNG=false ist (mindestens eine Rahmen-Methode erforderlich)',
    });

    // nur Gravurmarkierung → ok
    const gravur = parseConfig({
      ...base,
      CODIER_NADELMARKIERUNG: 'false',
      CODIER_GRAVURMARKIERUNG: 'true',
    });
    expect('errors' in gravur).toBe(false);
    if ('errors' in gravur) return;
    expect(gravur.config.codierNadelmarkierung).toBe(false);
    expect(gravur.config.codierGravurmarkierung).toBe(true);
    expect(gravur.config.codierKlebecodierung).toBe(true); // default

    // beide Rahmen-Methoden → ok (Text nennt dann beide)
    const both = parseConfig({ ...base, CODIER_GRAVURMARKIERUNG: 'true' });
    expect('errors' in both).toBe(false);

    // ungültiges boolesches Literal → Fehler
    const bad = parseConfig({ ...base, CODIER_KLEBECODIERUNG: 'vielleicht' });
    expect('errors' in bad).toBe(true);
    if (!('errors' in bad)) return;
    expect(bad.errors.some((e) => e.key === 'CODIER_KLEBECODIERUNG')).toBe(true);
  });
});

describe('parseConfig — error classes (German messages, aggregated, sorted by key)', () => {
  const errorCases: Array<[string, string, string]> = [
    ['error-kreis-verband-chars.env', 'KREIS_VERBAND', 'darf nur Buchstaben (inkl. Umlaute und ß), Leerzeichen, - und / enthalten'],
    ['error-kreis-verband-empty.env', 'KREIS_VERBAND', 'darf nicht leer sein'],
    ['error-logo-text-chars.env', 'LOGO_TEXT', 'darf nur Buchstaben (inkl. Umlaute und ß), Leerzeichen, - und / enthalten'],
    ['error-kv-web-url-missing.env', 'KV_WEB_URL', 'darf nicht leer sein'],
    ['error-kv-web-url-invalid.env', 'KV_WEB_URL', 'muss eine gültige http(s)-URL sein'],
    ['error-server-basis-url-path.env', 'SERVER_BASIS_URL', 'erwartet z. B. https://example.invalid, ohne Pfad'],
    ['error-email-required.env', 'EMAIL_ADRESSE', 'darf nicht leer sein, wenn ZEIGE_EMAIL=true'],
    ['error-email-invalid.env', 'EMAIL_ADRESSE', 'ist keine gültige E-Mail-Adresse'],
    ['error-telefon-required.env', 'TELEFON_NUMMER', 'darf nicht leer sein, wenn ZEIGE_TELEFON=true'],
    ['error-telefon-invalid.env', 'TELEFON_NUMMER', 'darf nur Ziffern, Leerzeichen und + / ( ) . - enthalten'],
    ['error-buchen-required.env', 'CODIERUNG_BUCHEN_URL', 'darf nicht leer sein, wenn ZEIGE_CODIERUNG_BUCHEN=true'],
    ['error-buchen-invalid-url.env', 'CODIERUNG_BUCHEN_URL', 'muss eine gültige http(s)-URL sein'],
    ['error-info-required.env', 'CODIERUNG_INFO_URL', 'darf nicht leer sein, wenn ZEIGE_CODIERUNG_INFO=true'],
    ['error-banner-too-long.env', 'BANNER_1_TEXT', 'darf höchstens 300 Zeichen lang sein'],
    ['error-barcode-c128a.env', 'BARCODE_TYP', 'C128A wird nicht mehr unterstützt — bitte CODE128 verwenden.'],
    ['error-barcode-c39plus.env', 'BARCODE_TYP', 'C39+ wird nicht mehr unterstützt — bitte CODE39EXT verwenden.'],
    ['error-barcode-unknown.env', 'BARCODE_TYP', 'muss CODE128, CODE39, CODE39EXT oder QR sein'],
    ['error-boolean-legacy-ja.env', 'ZEIGE_AKKU', 'migrieren'],
    ['error-boolean-invalid.env', 'ZEIGE_EMAIL', `muss 'true' oder 'false' sein`],
    ['error-tz-invalid.env', 'TZ', 'muss eine gültige Zeitzone sein (z. B. Europe/Berlin)'],
    ['error-port-range.env', 'PORT', 'muss zwischen 1 und 65535 liegen'],
    ['error-int-invalid.env', 'CACHE_MAX_AGE_DAYS', 'muss eine ganze Zahl sein'],
    ['error-cache-typo-gt-purge.env', 'CACHE_TYPO_DAYS', 'muss kleiner oder gleich CACHE_PURGE_MAX_AGE_DAYS sein'],
  ];

  it.each(errorCases)('%s → %s: %s', (fixture, key, reasonPart) => {
    const result = parseConfig(envFixture(fixture));
    expect('errors' in result).toBe(true);
    if (!('errors' in result)) return;
    const err = result.errors.find((e) => e.key === key);
    expect(err).toBeDefined();
    expect(err!.reason).toContain(reasonPart);
  });

  it('ORT_INITIAL: accepts valid names, rejects invalid ones', () => {
    const base = envFixture('minimal-valid.env');
    expect('errors' in parseConfig({ ...base, ORT_INITIAL: 'St. Augustin' })).toBe(false);
    expect('errors' in parseConfig({ ...base, ORT_INITIAL: 'Bad Homburg v.d. Höhe' })).toBe(false);
    expect('errors' in parseConfig({ ...base, ORT_INITIAL: 'st. Augustin' })).toBe(true);
    expect('errors' in parseConfig({ ...base, ORT_INITIAL: 'Beispielstadt ' })).toBe(false); // trimmed before the regex
    expect('errors' in parseConfig({ ...base, ORT_INITIAL: '7Stadt' })).toBe(true);
    expect('errors' in parseConfig({ ...base, ORT_INITIAL: 'Beispielstadt 7' })).toBe(true);
  });

  it('SERVER_BASIS_URL accepts an origin without path and trims trailing slash', () => {
    const base = envFixture('minimal-valid.env');
    const result = parseConfig({ ...base, SERVER_BASIS_URL: 'https://example.invalid/' });
    expect('errors' in result).toBe(false);
    if ('errors' in result) return;
    expect(result.config.serverBasisUrl).toBe('https://example.invalid');
  });

  it('requires all six prices when PREISE_ANZEIGEN=true', () => {
    const result = parseConfig(envFixture('error-prices-required.env'));
    expect('errors' in result).toBe(true);
    if (!('errors' in result)) return;
    const keys = result.errors.map((e) => e.key);
    expect(keys).toEqual([
      'PREIS_ANHAENGER_MITGLIED',
      'PREIS_ANHAENGER_NICHT_MITGLIED',
      'AUFPREIS_AKKU_MITGLIED',
      'AUFPREIS_AKKU_NICHT_MITGLIED',
      'PREIS_NICHT_MITGLIED',
    ].sort()); // sorted by key
  });

  it('rejects invalid German decimals and negatives', () => {
    const result = parseConfig(envFixture('error-price-invalid.env'));
    expect('errors' in result).toBe(true);
    if (!('errors' in result)) return;
    expect(result.errors.some((e) => e.key === 'PREIS_NICHT_MITGLIED' && e.reason === 'muss eine Dezimalzahl sein (z. B. 12,50)')).toBe(true);
    expect(result.errors.some((e) => e.key === 'AUFPREIS_AKKU_NICHT_MITGLIED' && e.reason === 'muss eine Dezimalzahl sein (z. B. 12,50)')).toBe(true);
  });

  it('accepts German decimal edge cases (20, 12,50, 2,5, 20.50)', () => {
    const base = envFixture('minimal-valid.env');
    const withPrices = {
      ...base,
      PREISE_ANZEIGEN: 'true',
      PREIS_MITGLIED: '20',
      PREIS_NICHT_MITGLIED: '12,50',
      PREIS_ANHAENGER_MITGLIED: '2,5',
      PREIS_ANHAENGER_NICHT_MITGLIED: '20.50',
      AUFPREIS_AKKU_MITGLIED: '0',
      AUFPREIS_AKKU_NICHT_MITGLIED: '5',
    };
    const result = parseConfig(withPrices);
    expect('errors' in result).toBe(false);
    if ('errors' in result) return;
    expect(result.config.preisMitglied).toBe(20);
    expect(result.config.preisNichtMitglied).toBe(12.5);
    expect(result.config.preisAnhaengerMitglied).toBe(2.5);
    expect(result.config.preisAnhaengerNichtMitglied).toBe(20.5);
  });

  it('ETIKETTEN_ANZAHL: default 2, custom value accepted, 0 and > 10 rejected', () => {
    const base = envFixture('minimal-valid.env');
    const defaults = parseConfig(base);
    expect('errors' in defaults).toBe(false);
    if ('errors' in defaults) return;
    expect(defaults.config.etikettenAnzahl).toBe(2);

    const custom = parseConfig({ ...base, ETIKETTEN_ANZAHL: '3' });
    expect('errors' in custom).toBe(false);
    if ('errors' in custom) return;
    expect(custom.config.etikettenAnzahl).toBe(3);

    for (const bad of ['0', '11', 'zwei']) {
      const result = parseConfig({ ...base, ETIKETTEN_ANZAHL: bad });
      expect('errors' in result).toBe(true);
      if (!('errors' in result)) continue;
      expect(result.errors.some((e) => e.key === 'ETIKETTEN_ANZAHL')).toBe(true);
    }
  });

  it('requires UMSATZSTEUER_PROZENT iff VAT on (and prices on); range 0–100', () => {
    const required = parseConfig(envFixture('error-vat-percent-required.env'));
    expect('errors' in required).toBe(true);
    if ('errors' in required) {
      expect(required.errors.some((e) => e.key === 'UMSATZSTEUER_PROZENT' && e.reason === 'darf nicht leer sein, wenn ZEIGE_UMSATZSTEUER=true')).toBe(true);
    }
    const range = parseConfig(envFixture('error-vat-percent-range.env'));
    expect('errors' in range).toBe(true);
    if ('errors' in range) {
      expect(range.errors.some((e) => e.key === 'UMSATZSTEUER_PROZENT' && e.reason === 'muss zwischen 0 und 100 liegen')).toBe(true);
    }
  });

  it('CACHE_PURGE_MAX_AGE_DAYS equal to CACHE_MAX_AGE_DAYS is rejected (stale fallback would be destroyed)', () => {
    const result = parseConfig(envFixture('error-cache-knobs-equal.env'));
    expect('errors' in result).toBe(true);
    if (!('errors' in result)) return;
    expect(result.errors).toContainEqual({
      key: 'CACHE_PURGE_MAX_AGE_DAYS',
      reason: 'CACHE_PURGE_MAX_AGE_DAYS muss deutlich über CACHE_MAX_AGE_DAYS liegen, sonst entfällt der Ausfalls-Fallback',
    });
  });

  it('breaker knobs: defaults 5 / 60000, custom values accepted, < 1 rejected', () => {
    const base = envFixture('minimal-valid.env');
    const defaults = parseConfig(base);
    expect('errors' in defaults).toBe(false);
    if ('errors' in defaults) return;
    expect(defaults.config.breakerFailureThreshold).toBe(5);
    expect(defaults.config.breakerCooldownMs).toBe(60_000);

    const custom = parseConfig({ ...base, BREAKER_FAILURE_THRESHOLD: '3', BREAKER_COOLDOWN_MS: '120000' });
    expect('errors' in custom).toBe(false);
    if ('errors' in custom) return;
    expect(custom.config.breakerFailureThreshold).toBe(3);
    expect(custom.config.breakerCooldownMs).toBe(120_000);

    const bad = parseConfig({ ...base, BREAKER_FAILURE_THRESHOLD: '0', BREAKER_COOLDOWN_MS: '0' });
    expect('errors' in bad).toBe(true);
    if (!('errors' in bad)) return;
    expect(bad.errors).toContainEqual({ key: 'BREAKER_FAILURE_THRESHOLD', reason: 'muss 1 oder größer sein' });
    expect(bad.errors).toContainEqual({ key: 'BREAKER_COOLDOWN_MS', reason: 'muss 1 oder größer sein' });
  });

  it('rate-limit knobs: defaults 20 / 200 / 200, custom values accepted, 0 = off', () => {
    const base = envFixture('minimal-valid.env');
    const custom = parseConfig({
      ...base,
      RATE_LIMIT_PER_MINUTE: '5',
      RATE_LIMIT_PER_HOUR: '50',
      UPSTREAM_BUDGET_PER_DAY: '100',
    });
    expect('errors' in custom).toBe(false);
    if ('errors' in custom) return;
    expect(custom.config.rateLimitPerMinute).toBe(5);
    expect(custom.config.rateLimitPerHour).toBe(50);
    expect(custom.config.upstreamBudgetPerDay).toBe(100);
    expect(custom.warnings).toEqual([]);

    const off = parseConfig({
      ...base,
      RATE_LIMIT_PER_MINUTE: '0',
      RATE_LIMIT_PER_HOUR: '0',
      UPSTREAM_BUDGET_PER_DAY: '0',
    });
    expect('errors' in off).toBe(false);
    if ('errors' in off) return;
    expect(off.config.rateLimitPerMinute).toBe(0);
    expect(off.config.rateLimitPerHour).toBe(0);
    expect(off.config.upstreamBudgetPerDay).toBe(0);

    const bad = parseConfig({ ...base, RATE_LIMIT_PER_HOUR: '-1', UPSTREAM_BUDGET_PER_DAY: 'viele' });
    expect('errors' in bad).toBe(true);
    if (!('errors' in bad)) return;
    expect(bad.errors).toContainEqual({ key: 'RATE_LIMIT_PER_HOUR', reason: 'muss eine ganze Zahl sein' });
    expect(bad.errors).toContainEqual({ key: 'UPSTREAM_BUDGET_PER_DAY', reason: 'muss eine ganze Zahl sein' });
  });

  it('CODE_SOURCE: defaults to upstream, accepts api, rejects invalid values', () => {
    const base = envFixture('minimal-valid.env');

    // default
    const def = parseConfig(base);
    expect('errors' in def).toBe(false);
    if ('errors' in def) return;
    expect(def.config.codeSource).toBe('upstream');
    expect(def.config.apiUrl).toBe('');

    // api mode with URL
    const api = parseConfig({ ...base, CODE_SOURCE: 'api', API_URL: 'https://api.example.invalid/code' });
    expect('errors' in api).toBe(false);
    if ('errors' in api) return;
    expect(api.config.codeSource).toBe('api');
    expect(api.config.apiUrl).toBe('https://api.example.invalid/code');

    // api mode without URL → error
    const apiNoUrl = parseConfig({ ...base, CODE_SOURCE: 'api' });
    expect('errors' in apiNoUrl).toBe(true);
    if (!('errors' in apiNoUrl)) return;
    expect(apiNoUrl.errors).toContainEqual({
      key: 'API_URL',
      reason: 'darf nicht leer sein, wenn CODE_SOURCE=api',
    });

    // invalid CODE_SOURCE value
    const bad = parseConfig({ ...base, CODE_SOURCE: 'bogus' });
    expect('errors' in bad).toBe(true);
    if (!('errors' in bad)) return;
    expect(bad.errors).toContainEqual({
      key: 'CODE_SOURCE',
      reason: `muss 'upstream' oder 'api' sein`,
    });

    // invalid API_URL format (even when unused)
    const badUrl = parseConfig({ ...base, API_URL: 'not-a-url' });
    expect('errors' in badUrl).toBe(true);

    // API_URL ignored (but format-validated) when codeSource=upstream
    const ignored = parseConfig({ ...base, API_URL: 'https://api.example.invalid/code' });
    expect('errors' in ignored).toBe(false);
    if ('errors' in ignored) return;
    expect(ignored.config.codeSource).toBe('upstream');
    expect(ignored.config.apiUrl).toBe('');
  });

  it('C128B and C39E+ are accepted', () => {
    const c128b = parseConfig(envFixture('valid-barcode-c128b.env'));
    expect('errors' in c128b).toBe(false);
    if ('errors' in c128b) return;
    expect(c128b.config.barcodeTyp).toBe('code128');
    expect(c128b.config.includeBarcodeCheck).toBe(false);

    const c39eplus = parseConfig(envFixture('valid-barcode-c39eplus.env'));
    expect('errors' in c39eplus).toBe(false);
    if ('errors' in c39eplus) return;
    expect(c39eplus.config.barcodeTyp).toBe('code39ext');
    expect(c39eplus.config.includeBarcodeCheck).toBe(true); // C39E+ adds the check character
  });

  it('QR is accepted as BARCODE_TYP (EIN as QR code instead of 1D bars)', () => {
    const qr = parseConfig(envFixture('valid-barcode-qr.env'));
    expect('errors' in qr).toBe(false);
    if ('errors' in qr) return;
    expect(qr.config.barcodeTyp).toBe('qr');
    expect(qr.config.includeBarcodeCheck).toBe(false);
  });

  it('reports multiple errors at once, sorted by key', () => {
    const result = parseConfig(envFixture('error-multiple.env'));
    expect('errors' in result).toBe(true);
    if (!('errors' in result)) return;
    const keys = result.errors.map((e) => e.key);
    expect(keys).toEqual([...keys].sort());
    expect(keys).toContain('BARCODE_TYP');
    expect(keys).toContain('TZ');
    expect(keys).toContain('KREIS_VERBAND');
    expect(keys).toContain('EMAIL_ADRESSE');
    expect(keys).toContain('CACHE_PURGE_MAX_AGE_DAYS');
    expect(keys.filter((k) => k.startsWith('PREIS_') || k.startsWith('AUFPREIS_')).length).toBe(6);
  });

  it('formats all errors as Konfigurationsfehler lines with the key order', () => {
    const result = parseConfig(envFixture('error-multiple.env'));
    if (!('errors' in result)) throw new Error('expected errors');
    const lines = formatConfigErrors(result.errors);
    expect(lines[0]).toMatch(/^Konfigurationsfehler: [A-Z_]+ — /);
    expect(lines.length).toBe(result.errors.length);
  });
});

describe('parseConfig — warnings (non-fatal)', () => {
  it('ZEIGE_UMSATZSTEUER=true without PREISE_ANZEIGEN=true: VAT ignored, warning printed, process starts', () => {
    const result = parseConfig(envFixture('warning-vat-without-prices.env'));
    expect('errors' in result).toBe(false);
    if ('errors' in result) return;
    expect(result.config.zeigeUmsatzsteuer).toBe(false);
    expect(result.config.umsatzsteuerProzent).toBe(0);
    expect(formatConfigWarnings(result.warnings)).toContain(
      'Warnung: ZEIGE_UMSATZSTEUER=true ohne PREISE_ANZEIGEN=true — Umsatzsteuer wird nicht angezeigt',
    );
  });

  it('RATE_LIMIT_PER_HOUR below RATE_LIMIT_PER_MINUTE: warning, process starts', () => {
    const result = parseConfig({
      ...envFixture('minimal-valid.env'),
      RATE_LIMIT_PER_MINUTE: '50',
      RATE_LIMIT_PER_HOUR: '10',
    });
    expect('errors' in result).toBe(false);
    if ('errors' in result) return;
    expect(formatConfigWarnings(result.warnings)).toContain(
      'Warnung: RATE_LIMIT_PER_HOUR — liegt unter RATE_LIMIT_PER_MINUTE, das Minutenfenster ist damit wirkungslos',
    );
  });

  it('unused-but-present UMSATZSTEUER_PROZENT=0 with VAT off: no error, no warning', () => {
    const result = parseConfig(envFixture('valid-vat-unused-percent.env'));
    expect('errors' in result).toBe(false);
    if ('errors' in result) return;
    expect(result.warnings).toEqual([]);
  });

  it('BANNER_1_URL without BANNER_1_TEXT: warning, process starts', () => {
    const base = envFixture('kv-beispielstadt.env');
    const result = parseConfig({ ...base, BANNER_1_TEXT: '', BANNER_1_URL: 'https://beispielstadt.invalid/leer' });
    expect('errors' in result).toBe(false);
    if ('errors' in result) return;
    expect(result.config.banner1Url).toBe('https://beispielstadt.invalid/leer');
    expect(formatConfigWarnings(result.warnings)).toContain(
      'Warnung: BANNER_1_URL ohne BANNER_1_TEXT — das Banner wird nicht angezeigt — der Link ist wirkungslos',
    );
  });

  it('BANNER_3_URL without BANNER_3_TEXT: warning, process starts', () => {
    const base = envFixture('kv-beispielstadt.env');
    const result = parseConfig({ ...base, BANNER_3_TEXT: '', BANNER_3_URL: 'https://beispielstadt.invalid/leer' });
    expect('errors' in result).toBe(false);
    if ('errors' in result) return;
    expect(result.config.banner3Url).toBe('https://beispielstadt.invalid/leer');
    expect(formatConfigWarnings(result.warnings)).toContain(
      'Warnung: BANNER_3_URL ohne BANNER_3_TEXT — das Banner wird nicht angezeigt — der Link ist wirkungslos',
    );
  });

  it('BANNER_3_URL with an invalid URL: error (https only)', () => {
    const base = envFixture('kv-beispielstadt.env');
    for (const url of ['ftp://beispielstadt.invalid', 'http://beispielstadt.invalid', 'nicht-eine-url']) {
      const result = parseConfig({ ...base, BANNER_3_URL: url });
      expect('errors' in result).toBe(true);
      if (!('errors' in result)) return;
      const err = result.errors.find((e) => e.key === 'BANNER_3_URL');
      expect(err).toBeDefined();
      expect(err!.reason).toContain('muss eine gültige https-URL sein');
    }
  });

  it('BANNER_1_URL with an invalid URL: error (https only)', () => {
    const base = envFixture('kv-beispielstadt.env');
    for (const url of ['ftp://beispielstadt.invalid', 'http://beispielstadt.invalid', 'nicht-eine-url']) {
      const result = parseConfig({ ...base, BANNER_1_URL: url });
      expect('errors' in result).toBe(true);
      if (!('errors' in result)) return;
      const err = result.errors.find((e) => e.key === 'BANNER_1_URL');
      expect(err).toBeDefined();
      expect(err!.reason).toContain('muss eine gültige https-URL sein');
    }
  });

  it('unused-but-present values are still format-validated', () => {
    const base = envFixture('minimal-valid.env');
    const result = parseConfig({ ...base, UMSATZSTEUER_PROZENT: 'abc' });
    expect('errors' in result).toBe(true);
  });
});
