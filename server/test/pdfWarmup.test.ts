/**
 * shouldWarmOnIdle (client/src/form/pdfWarmup.ts): the gate for the idle
 * warm-up of the lazy PDF chunk. Pure logic, no DOM — node-testable.
 * Interaction-based warming (resolve.ts) is intentionally NOT gated.
 */

import { describe, expect, it } from 'vitest';

import { shouldWarmOnIdle } from '../../client/src/form/pdfWarmup.js';

describe('shouldWarmOnIdle', () => {
  it('warms when the Network Information API is unavailable (Safari, Firefox)', () => {
    expect(shouldWarmOnIdle(undefined)).toBe(true);
  });

  it('warms on fast or unknown connections', () => {
    expect(shouldWarmOnIdle({ effectiveType: '4g' })).toBe(true);
    expect(shouldWarmOnIdle({})).toBe(true);
    expect(shouldWarmOnIdle({ saveData: false, effectiveType: '4g' })).toBe(true);
  });

  it('skips when the user enabled data saver — even on 4g', () => {
    expect(shouldWarmOnIdle({ saveData: true, effectiveType: '4g' })).toBe(false);
    expect(shouldWarmOnIdle({ saveData: true })).toBe(false);
  });

  it('skips on slow connections (slow-2g, 2g, 3g)', () => {
    expect(shouldWarmOnIdle({ effectiveType: 'slow-2g' })).toBe(false);
    expect(shouldWarmOnIdle({ effectiveType: '2g' })).toBe(false);
    expect(shouldWarmOnIdle({ effectiveType: '3g' })).toBe(false);
  });
});
