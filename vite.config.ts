import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// jsPDF's optional dynamic imports (only used by its .html()/.svg() paths,
// which this app never calls) — aliased to a throwing stub so html2canvas,
// DOMPurify and canvg/core-js (~380 kB) are never bundled or transferred.
const jspdfOptionalStub = fileURLToPath(
  new URL('./client/src/pdf/jspdfOptionalStub.ts', import.meta.url),
);

// Version source: package.json by default (dev builds). Release builds inject
// the git tag via APP_VERSION (08 § CI/CD: ci.yml release job passes
// --build-arg APP_VERSION=<tag without v> → Dockerfile exports it here) — the
// released image's PDF footer always shows the tag it was built from.
const version = process.env.APP_VERSION || pkg.version;

export default defineConfig({
  root: 'client',
  resolve: {
    alias: [
      { find: /^html2canvas$/, replacement: jspdfOptionalStub },
      { find: /^dompurify$/, replacement: jspdfOptionalStub },
      { find: /^canvg$/, replacement: jspdfOptionalStub },
    ],
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
});
