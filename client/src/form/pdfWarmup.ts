/**
 * Idle warm-up gate for the lazy PDF chunk (client/src/form/resolve.ts).
 * Pure decision logic — kept DOM-free so it is unit-testable in node.
 */

/** Minimal shape of the (non-standard) Network Information API. */
export interface ConnectionLike {
  saveData?: boolean;
  effectiveType?: string;
}

/**
 * Whether the PDF chunk may be preloaded while the page sits idle.
 *
 * - No Network Information API (Safari, Firefox) → warm: iOS is the primary
 *   mobile platform here, and the chunk is only ~168 kB brotli since
 *   precompression; defaulting to "don't warm" would punish exactly those
 *   users the warm-up exists for.
 * - saveData → skip: the user explicitly asked for less data.
 * - slow-2g/2g/3g → skip: on slow links the idle download would compete with
 *   the streetcode lookups the user is actually waiting for.
 *
 * Interaction-based warming (typing, pointerdown on the button) applies
 * regardless of this gate — it is tied to user intent.
 */
export function shouldWarmOnIdle(conn: ConnectionLike | undefined): boolean {
  if (!conn) return true;
  if (conn.saveData === true) return false;
  const type = conn.effectiveType;
  return type === undefined || (type !== 'slow-2g' && type !== '2g' && type !== '3g');
}
