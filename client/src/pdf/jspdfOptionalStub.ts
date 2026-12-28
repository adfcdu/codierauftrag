/**
 * Stub for jsPDF's optional dynamic imports (html2canvas, dompurify, canvg).
 *
 * jsPDF 4.x declares these as optionalDependencies and imports them lazily,
 * only for its .html() / .svg() rendering paths. This app draws the PDF in
 * exact mm coordinates and never calls those paths, so vite.config.ts aliases
 * the three bare specifiers here: the ~380 kB of dead chunks (html2canvas,
 * DOMPurify, canvg/core-js) disappear from the build and can never be
 * transferred to a client.
 *
 * The packages stay installed in node_modules (npm pulls them in as jsPDF
 * optionalDependencies); the alias only keeps them out of the bundle. If a
 * future change ever calls doc.html()/.svg(), this throw makes the gap loud
 * instead of silently downloading 380 kB.
 *
 * The error message deliberately names "jsPDF": scripts/check-bundle.mjs
 * classifies chunks containing that marker as part of the lazy PDF stack,
 * which is exactly where this stub belongs.
 */
export default function jspdfOptionalFeatureNotBundled(): never {
  throw new Error(
    'jsPDF optional feature (html2canvas/dompurify/canvg) is not bundled — ' +
      'this app never calls doc.html()/.svg(); see client/src/pdf/jspdfOptionalStub.ts',
  );
}
