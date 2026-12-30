/**
 * scripts/precompress.mjs (build step): writes .br/.gz siblings next to every
 * text asset in client/dist so @fastify/static can serve them with
 * `preCompressed: true` (server/src/app.ts) — the ~596 kB PDF chunk transfers
 * as ~168 kB brotli. Tested end-to-end through the CLI against a tmp dir.
 */

import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../../scripts/precompress.mjs', import.meta.url));

let dirs: string[] = [];

afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});

describe('scripts/precompress.mjs', () => {
  it('writes .br + .gz for text assets only, round-trip lossless and smaller', () => {
    const dir = mkdtempSync(join(tmpdir(), 'codierauftrag-precompress-'));
    dirs.push(dir);
    mkdirSync(join(dir, 'assets'), { recursive: true });
    const js = 'console.log("codierauftrag");\n'.repeat(200);
    const css = 'body { color: #123456; }\n'.repeat(200);
    writeFileSync(join(dir, 'assets', 'app.js'), js);
    writeFileSync(join(dir, 'assets', 'app.css'), css);
    // already-compressed binary format — must be skipped
    writeFileSync(join(dir, 'assets', 'logo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]));
    // TTF is compressible (brotli roughly halves it) — the lazy PDF fonts rely on that
    const ttf = Buffer.alloc(4096);
    for (let i = 0; i < ttf.length; i++) ttf[i] = i % 251;
    writeFileSync(join(dir, 'assets', 'font.ttf'), ttf);

    const out = execFileSync(process.execPath, [script, dir], { encoding: 'utf8' });
    expect(out).toContain('precompress OK');

    for (const f of ['app.js', 'app.css', 'font.ttf']) {
      const raw = readFileSync(join(dir, 'assets', f));
      const br = readFileSync(join(dir, 'assets', `${f}.br`));
      const gz = readFileSync(join(dir, 'assets', `${f}.gz`));
      expect(brotliDecompressSync(br)).toEqual(raw);
      expect(gunzipSync(gz)).toEqual(raw);
      expect(br.length).toBeLessThan(raw.length);
      expect(gz.length).toBeLessThan(raw.length);
    }
    expect(existsSync(join(dir, 'assets', 'logo.png.br'))).toBe(false);
    expect(existsSync(join(dir, 'assets', 'logo.png.gz'))).toBe(false);
  });
});
