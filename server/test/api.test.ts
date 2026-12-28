/**
 * Upstream-Hinweis: Der echte Upstream (z. B. https://fa-technik-adfc.de/fein) ist
 * langsam und hat strenge Rate-Limits. Tests dürfen ihn NICHT direkt erreichen.
 * makeApp hier reicht keinen fetchFn-Stub durch — deshalb nur Endpunkte testen,
 * die keinen Upstream-Lookup auslösen (/api/config, /healthz, Fehlerseiten, Static).
 * Für Lookup-Tests: streetcode.test.ts (dort mit fetchFn-Stub + UPSTREAM_URLS auf
 * einen Stub-Host, z. B. https://stub/fein).
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync, brotliDecompressSync, gunzipSync, gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { AppHandle, CreateAppResult } from '../src/app.js';
import { envFixture } from './helpers/fixtures.js';
import { buildPublicConfig } from '../src/routes/config.js';
import { renderErrorPage } from '../src/errorPage.js';
import { parseConfig } from '../src/config/parseConfig.js';

let appToClose: AppHandle | null = null;
let dirs: string[] = [];

function tmpDb(): string {
  const dir = mkdtempSync(join(tmpdir(), 'codierauftrag-api-'));
  dirs.push(dir);
  return join(dir, 'cache.sqlite');
}

async function makeApp(
  envOverrides: Record<string, string | undefined> = {},
  clientRoot?: string,
): Promise<Extract<CreateAppResult, { ok: true }>> {
  const env = {
    ...envFixture('kv-beispielstadt.env'),
    CACHE_DB_PATH: tmpDb(),
    ...envOverrides,
  };
  const handle = await createApp({ env, version: '1.0.0-test', clientRoot });
  if (!handle.ok) throw new Error('app failed to start: ' + JSON.stringify(handle.errors));
  appToClose = handle;
  return handle;
}

afterEach(async () => {
  if (appToClose) await appToClose.close();
  appToClose = null;
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});

describe('GET /api/config', () => {
  it('serves exactly the public subset — no infra keys, ortInitial + zeitzone present', async () => {
    const app = await makeApp();
    const res = await app.app.inject({ method: 'GET', url: '/api/config' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toEqual({
      kreisVerband: 'KV Beispielstadt',
      logoText: 'Beispielstadt',
      kvWebUrl: 'https://beispielstadt.adfc.de',
      ortInitial: 'Beispielstadt',
      datenschutzUrl: 'https://beispielstadt.invalid/datenschutz',
      zeigeAkku: true,
      zeigeCarbonRahmen: true,
      codierNadelmarkierung: true,
      codierGravurmarkierung: false,
      codierKlebecodierung: true,
      zeigeEmail: true,
      emailAdresse: 'codierung@beispielstadt.invalid',
      zeigeFehlerEmail: true,
      fehlerEmailAdresse: 'webmaster@beispielstadt.invalid',
      zeigeTelefon: true,
      telefonNummer: '0123 456789',
      zeigePreise: true,
      preisMitglied: 5,
      preisNichtMitglied: 20,
      preisAnhaengerMitglied: 5,
      preisAnhaengerNichtMitglied: 20,
      aufpreisAkkuMitglied: 2.5,
      aufpreisAkkuNichtMitglied: 5,
      etikettenAnzahl: 2,
      zeigeUmsatzsteuer: false,
      umsatzsteuerProzent: 0,
      zeigeBarzahlung: true,
      zeigeKartenzahlung: false,
      zeigeEigentumsnachweis: true,
      pdfNurEineSeite: false,
      zeigeCodierungBuchen: true,
      codierungBuchenUrl: 'https://beispielstadt.invalid/codiertermin',
      zeigeCodierungInfo: true,
      codierungInfoUrl: 'https://beispielstadt.invalid/codierung',
      banner1Text: 'Angebots-Hinweis 1',
      banner2Text: 'Angebots-Hinweis 2',
      banner3Text: 'Angebots-Hinweis 3',
      banner1Url: 'https://beispielstadt.invalid/hinweis-1',
      banner2Url: '',
      banner3Url: 'https://beispielstadt.invalid/hinweis-3',
      barcodeTyp: 'code128',
      includeBarcodeCheck: false,
      umlauteImBarcode: false,
      inklusiveJahr: true,
      zeitzone: 'Europe/Berlin',
      version: '1.0.0-test',
    });
    for (const forbidden of [
      'serverBasisUrl',
      'upstreamUrls',
      'cacheDbPath',
      'cacheEnabled',
      'port',
      'rateLimitPerMinute',
      'cacheMaxAgeDays',
    ]) {
      expect(body).not.toHaveProperty(forbidden);
    }
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('returns byte-identical bodies on repeat calls (frozen at boot)', async () => {
    const app = await makeApp();
    const r1 = await app.app.inject({ method: 'GET', url: '/api/config' });
    const r2 = await app.app.inject({ method: 'GET', url: '/api/config' });
    expect(r1.body).toBe(r2.body);
  });
});

describe('security headers', () => {
  it('CSP, nosniff, no-referrer, X-Frame-Options: DENY on every response surface', async () => {
    const app = await makeApp();
    for (const url of ['/', '/api/config', '/healthz', '/gibtsnicht', '/api/unknown']) {
      const res = await app.app.inject({ method: 'GET', url });
      expect(res.headers['content-security-policy'], url).toBe(
        "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'",
      );
      expect(res.headers['x-content-type-options'], url).toBe('nosniff');
      expect(res.headers['referrer-policy'], url).toBe('no-referrer');
      expect(res.headers['x-frame-options'], url).toBe('DENY');
    }
  });

  it('static cache-control: hashed assets immutable, everything else no-cache', async () => {
    const app = await makeApp();
    const asset = '/assets/index.js';
    const res = await app.app.inject({ method: 'GET', url: asset });
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    const page = await app.app.inject({ method: 'GET', url: '/' });
    expect(page.headers['cache-control']).toBe('no-cache');
    const config = await app.app.inject({ method: 'GET', url: '/api/config' });
    expect(config.headers['cache-control']).toBe('no-store');
  });
});

describe('static precompressed assets', () => {
  it('serves .br/.gz siblings per Accept-Encoding (br preferred), identity without', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'codierauftrag-client-'));
    dirs.push(dir); // removed in afterEach
    mkdirSync(join(dir, 'assets'), { recursive: true });
    const js = 'console.log("codierauftrag");\n'.repeat(100);
    writeFileSync(join(dir, 'assets', 'app.js'), js);
    writeFileSync(join(dir, 'assets', 'app.js.br'), brotliCompressSync(js));
    writeFileSync(join(dir, 'assets', 'app.js.gz'), gzipSync(js));

    const app = await makeApp({}, dir);

    const br = await app.app.inject({
      method: 'GET',
      url: '/assets/app.js',
      headers: { 'accept-encoding': 'gzip, deflate, br' },
    });
    expect(br.statusCode).toBe(200);
    expect(br.headers['content-encoding']).toBe('br');
    expect(br.headers.vary).toContain('accept-encoding');
    expect(brotliDecompressSync(br.rawPayload).toString('utf8')).toBe(js);

    const gz = await app.app.inject({
      method: 'GET',
      url: '/assets/app.js',
      headers: { 'accept-encoding': 'gzip' },
    });
    expect(gz.statusCode).toBe(200);
    expect(gz.headers['content-encoding']).toBe('gzip');
    expect(gunzipSync(gz.rawPayload).toString('utf8')).toBe(js);

    const raw = await app.app.inject({ method: 'GET', url: '/assets/app.js' });
    expect(raw.statusCode).toBe(200);
    expect(raw.headers['content-encoding']).toBeUndefined();
    expect(raw.body).toBe(js);
  });

  it('identity fallback when no compressed sibling exists (fixtures, dev)', async () => {
    const app = await makeApp({}, tmpClientRoot(true));
    const res = await app.app.inject({
      method: 'GET',
      url: '/img/og-preview.png',
      headers: { 'accept-encoding': 'gzip, br' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-encoding']).toBeUndefined();
    expect(res.headers['content-type']).toBe('image/png');
  });
});

describe('GET /healthz', () => {
  it('returns 200 text/plain "ok"', async () => {
    const app = await makeApp();
    const res = await app.app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe('ok');
  });
});

describe('error surfaces', () => {
  it('unknown path → HTML error page with status 404 (title, contacts, local Datenschutz link)', async () => {
    const app = await makeApp();
    const res = await app.app.inject({ method: 'GET', url: '/gibtsnicht' });
    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.body).toContain('<title>Codierformular - Fehler</title>');
    expect(res.body).toContain('Es ist ein interner Fehler aufgetreten');
    expect(res.body).toContain('Bitte versuchen Sie es später erneut.');
    expect(res.body).toContain('<a href="mailto:codierung@beispielstadt.invalid">E-Mail: codierung@beispielstadt.invalid</a>');
    expect(res.body).toContain('<a href="tel:0123456789">Telefon: 0123 456789</a>');
    expect(res.body).toContain('href="impressum_datenschutz.html"');
    expect(res.body).toContain('Impressum und Datenschutz');
  });

  it('contact lines appear iff the toggles are on', () => {
    const base = envFixture('kv-beispielstadt.env');
    const withContacts = parseConfig(base);
    if ('errors' in withContacts) throw new Error('fixture invalid');
    const html = renderErrorPage(withContacts.config);
    expect(html).toContain('<a href="mailto:codierung@beispielstadt.invalid">E-Mail: codierung@beispielstadt.invalid</a>');
    expect(html).toContain('<a href="tel:0123456789">Telefon: 0123 456789</a>');

    const noContacts = parseConfig({
      ...envFixture('minimal-valid.env'),
    });
    if ('errors' in noContacts) throw new Error('fixture invalid');
    const html2 = renderErrorPage(noContacts.config);
    expect(html2).not.toContain('E-Mail:');
    expect(html2).not.toContain('Telefon:');
    expect(html2).toContain('Impressum und Datenschutz');
  });

  it('unknown /api path → structured JSON 404', async () => {
    const app = await makeApp();
    const res = await app.app.inject({ method: 'GET', url: '/api/unknown' });
    expect(res.statusCode).toBe(404);
    expect(res.json().state).toBe('invalid_request');
  });

  it('unhandled API error → JSON 500; unhandled page error → HTML error page 500', async () => {
    const app = await makeApp();
    app.app.get('/api/boom', async () => {
      throw new Error('boom');
    });
    app.app.get('/boom', async () => {
      throw new Error('boom');
    });
    const apiRes = await app.app.inject({ method: 'GET', url: '/api/boom' });
    expect(apiRes.statusCode).toBe(500);
    expect(apiRes.json().state).toBe('internal_error');
    const pageRes = await app.app.inject({ method: 'GET', url: '/boom' });
    expect(pageRes.statusCode).toBe(500);
    expect(pageRes.headers['content-type']).toContain('text/html');
    expect(pageRes.body).toContain('<title>Codierformular - Fehler</title>');
  });
});

describe('buildPublicConfig — the generic example body', () => {
  it('matches the generic example body', () => {
    const parsed = parseConfig(envFixture('kv-beispielstadt.env'));
    if ('errors' in parsed) throw new Error('fixture invalid');
    const c = parsed.config;
    expect(buildPublicConfig(c, '1.0.0')).toMatchObject({
      kreisVerband: 'KV Beispielstadt',
      logoText: 'Beispielstadt',
      kvWebUrl: 'https://beispielstadt.adfc.de',
      ortInitial: 'Beispielstadt',
      datenschutzUrl: 'https://beispielstadt.invalid/datenschutz',
      zeigeAkku: true,
      zeigeCarbonRahmen: true,
      codierNadelmarkierung: true,
      codierGravurmarkierung: false,
      codierKlebecodierung: true,
      zeigeEmail: true,
      emailAdresse: 'codierung@beispielstadt.invalid',
      zeigeFehlerEmail: true,
      fehlerEmailAdresse: 'webmaster@beispielstadt.invalid',
      zeigeTelefon: true,
      telefonNummer: '0123 456789',
      zeigePreise: true,
      preisMitglied: 5,
      preisNichtMitglied: 20,
      preisAnhaengerMitglied: 5,
      preisAnhaengerNichtMitglied: 20,
      aufpreisAkkuMitglied: 2.5,
      aufpreisAkkuNichtMitglied: 5,
      etikettenAnzahl: 2,
      zeigeUmsatzsteuer: false,
      umsatzsteuerProzent: 0,
      zeigeBarzahlung: true,
      zeigeKartenzahlung: false,
      zeigeEigentumsnachweis: true,
      pdfNurEineSeite: false,
      zeigeCodierungBuchen: true,
      codierungBuchenUrl: 'https://beispielstadt.invalid/codiertermin',
      zeigeCodierungInfo: true,
      codierungInfoUrl: 'https://beispielstadt.invalid/codierung',
      banner1Text: 'Angebots-Hinweis 1',
      banner2Text: 'Angebots-Hinweis 2',
      banner3Text: 'Angebots-Hinweis 3',
      banner1Url: 'https://beispielstadt.invalid/hinweis-1',
      banner2Url: '',
      banner3Url: 'https://beispielstadt.invalid/hinweis-3',
      barcodeTyp: 'code128',
      includeBarcodeCheck: false,
      umlauteImBarcode: false,
      inklusiveJahr: true,
      zeitzone: 'Europe/Berlin',
      version: '1.0.0',
    });
  });
});

// ── GET / — server-side OG rendering (link preview) ─────────────────────────

// Minimal placeholder head as shipped in client/index.html (after Vite build).
const INDEX_HTML = `<!DOCTYPE html>
<html lang="de">
  <head>
    <meta charset="utf-8">
    <title>{{TITLE}}</title>
    <meta name="description" content="{{DESCRIPTION}}">
    <meta property="og:site_name" content="{{SITE_NAME}}">
    <meta property="og:url" content="{{OG_URL}}">
    <meta property="og:title" content="{{OG_TITLE}}">
    <meta property="og:image" content="{{OG_IMAGE}}">
  </head>
  <body></body>
</html>
`;

// Minimal 1×1 transparent PNG — never the real asset.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

function tmpClientRoot(withIndex: boolean): string {
  const dir = mkdtempSync(join(tmpdir(), 'codierauftrag-client-'));
  dirs.push(dir); // removed in afterEach
  mkdirSync(join(dir, 'img'), { recursive: true });
  writeFileSync(join(dir, 'img', 'og-preview.png'), PNG_1X1);
  if (withIndex) writeFileSync(join(dir, 'index.html'), INDEX_HTML);
  return dir;
}

describe('GET / — server-side OG rendering (link preview)', () => {
  it('renders substituted meta tags, no raw {{ tokens, correct content type', async () => {
    const app = await makeApp({}, tmpClientRoot(true));
    const res = await app.app.inject({ method: 'GET', url: '/' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.body).not.toContain('{{');
    expect(res.body).toContain('<title>Codierauftrag - ADFC KV Beispielstadt</title>');
    expect(res.body).toContain('og:title" content="Codierauftrag - ADFC KV Beispielstadt"');
    expect(res.body).toContain('og:site_name" content="ADFC KV Beispielstadt"');
  });

  it('GET /index.html → 301 to / (the raw template never leaks)', async () => {
    const app = await makeApp({}, tmpClientRoot(true));
    const res = await app.app.inject({ method: 'GET', url: '/index.html' });
    expect(res.statusCode).toBe(301);
    expect(res.headers.location).toBe('/');
  });

  it('empty SERVER_BASIS_URL → derived from the request host, always https', async () => {
    const app = await makeApp({ SERVER_BASIS_URL: '' }, tmpClientRoot(true));
    const res = await app.app.inject({
      method: 'GET',
      url: '/',
      headers: { host: 'example.invalid' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('og:url" content="https://example.invalid/"');
    expect(res.body).toContain('og:image" content="https://example.invalid/img/og-preview.png"');
  });

  it('configured SERVER_BASIS_URL wins over the request Host header', async () => {
    const app = await makeApp({}, tmpClientRoot(true));
    const res = await app.app.inject({
      method: 'GET',
      url: '/',
      headers: { host: 'other.invalid' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('og:url" content="https://codierformular.beispielstadt.invalid/"');
    expect(res.body).toContain(
      'og:image" content="https://codierformular.beispielstadt.invalid/img/og-preview.png"',
    );
    expect(res.body).not.toContain('other.invalid');
  });

  it('clientRoot without index.html → app boots, GET / → 404 error page', async () => {
    const app = await makeApp({}, tmpClientRoot(false));
    const res = await app.app.inject({ method: 'GET', url: '/' });
    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.body).toContain('<title>Codierformular - Fehler</title>');
  });

  it('regression: /img/og-preview.png is served by static, not the renderer', async () => {
    const app = await makeApp({}, tmpClientRoot(true));
    const res = await app.app.inject({ method: 'GET', url: '/img/og-preview.png' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
  });

  it('regression: /healthz and /api/config are unchanged', async () => {
    const app = await makeApp({}, tmpClientRoot(true));
    const healthz = await app.app.inject({ method: 'GET', url: '/healthz' });
    expect(healthz.statusCode).toBe(200);
    expect(healthz.body).toBe('ok');
    const config = await app.app.inject({ method: 'GET', url: '/api/config' });
    expect(config.statusCode).toBe(200);
    expect(config.headers['content-type']).toBe('application/json; charset=utf-8');
  });
});
