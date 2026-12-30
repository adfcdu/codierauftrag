#!/usr/bin/env node
/**
 * Precompress static build assets (brotli + gzip) so the server can serve them
 * via @fastify/static with `preCompressed: true` (server/src/app.ts). The lazy
 * PDF chunk (~596 kB) then transfers as ~170 kB brotli instead of raw — on
 * mobile networks that is the difference between a wait and a non-wait.
 *
 * No runtime dependency and no per-request CPU: node:zlib at build time only.
 * Runs after `vite build` (wired into `npm run build`, so the Docker release
 * build produces the compressed siblings automatically). Already-compressed
 * binary formats (woff2, png, ico, ...) are skipped — brotli cannot shrink
 * them further. Usage: node scripts/precompress.mjs [dir] (default client/dist).
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, gzipSync, constants } from 'node:zlib';

/** Text assets benefit from compression; woff2/png/ico are already compressed and
 *  skipped. TTF is NOT pre-compressed (brotli roughly halves it) — the PDF font
 *  files are fetched lazily on "Codierauftrag herunterladen", so their transfer
 *  size matters. */
const COMPRESSIBLE = new Set(['.js', '.css', '.html', '.svg', '.json', '.txt', '.webmanifest', '.ttf']);

const BROTLI_QUALITY = 11; // build-time only — squeeze the last percent out
const GZIP_LEVEL = 9;

export function precompressDir(dir) {
  let files = 0;
  let before = 0;
  let afterBr = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = precompressDir(path);
      files += sub.files;
      before += sub.before;
      afterBr += sub.afterBr;
      continue;
    }
    if (!COMPRESSIBLE.has(extname(entry.name))) continue;
    const raw = readFileSync(path);
    const br = brotliCompressSync(raw, {
      params: { [constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY },
    });
    const gz = gzipSync(raw, { level: GZIP_LEVEL });
    writeFileSync(path + '.br', br);
    writeFileSync(path + '.gz', gz);
    files += 1;
    before += raw.length;
    afterBr += br.length;
  }
  return { files, before, afterBr };
}

const invokedDirectly =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  const dir = process.argv[2] ?? fileURLToPath(new URL('../client/dist', import.meta.url));
  const { files, before, afterBr } = precompressDir(dir);
  console.log(
    `precompress OK: ${files} file(s), ${before} B raw → ${afterBr} B brotli ` +
      `(${Math.round((afterBr / before) * 100)} %); .br + .gz siblings written to ${dir}`,
  );
}
