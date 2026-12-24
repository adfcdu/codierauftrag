/**
 * API client — the second-generation JSON code service.
 * Implements the same UpstreamClient interface as the legacy HTML-scraping
 * client, so the resolver can use either interchangeably.
 * Transport: GET with query params, JSON response (UTF-8).
 */

import type { UpstreamClient, UpstreamResult, UpstreamClientDeps } from './upstream.js';
import { UpstreamUnavailableError } from './upstream.js';

const BODY_CAP = 1_048_576; // ~1 MB response size cap
const ATTEMPT_TIMEOUT_MS = 30_000;

/** Expected JSON response shape from the new API. */
interface ApiResponse {
  state: 'single' | 'street_candidates' | 'city_candidates' | 'not_found';
  city?: string;
  plateCode?: string;
  subCode?: string;
  ags?: string;
  street?: { code: string; name: string };
  candidates?: { name?: string; display?: string; kz?: string; ags: string }[];
}

function parseApiResponse(json: unknown): UpstreamResult | null {
  if (typeof json !== 'object' || json === null) return null;
  const data = json as ApiResponse;

  switch (data.state) {
    case 'single':
      if (!data.city || !data.plateCode || data.subCode === undefined || !data.ags) return null;
      return {
        state: 'single',
        city: data.city,
        plateCode: data.plateCode,
        subCode: data.subCode,
        ags: data.ags,
        street: data.street,
      };
    case 'street_candidates':
      if (!data.city || !data.plateCode || data.subCode === undefined || !data.ags || !data.candidates) return null;
      return {
        state: 'street_candidates',
        city: data.city,
        plateCode: data.plateCode,
        subCode: data.subCode,
        ags: data.ags,
        candidates: data.candidates.map((c) => ({ name: c.name ?? '', ags: c.ags })),
      };
    case 'city_candidates':
      if (!data.candidates) return null;
      return {
        state: 'city_candidates',
        candidates: data.candidates.map((c) => ({
          display: c.display ?? c.name ?? '',
          kz: c.kz ?? '',
          ags: c.ags,
        })),
      };
    case 'not_found':
      return { state: 'not_found' };
    default:
      return null;
  }
}

async function readBodyCapped(res: Response): Promise<Buffer> {
  if (!res.body) {
    return Buffer.from(await res.arrayBuffer());
  }
  const reader = res.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > BODY_CAP) {
      await reader.cancel();
      throw new Error('api body exceeds size cap');
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

export function createApiClient(deps: UpstreamClientDeps): UpstreamClient {
  const doFetch = deps.fetchFn ?? fetch;
  const timeoutMs = deps.timeoutMs ?? ATTEMPT_TIMEOUT_MS;
  const userAgent = `codierauftrag/${deps.version}`;
  const now = deps.now ?? Date.now;
  const breakerFailureThreshold = deps.breakerFailureThreshold ?? 5;
  const breakerCooldownMs = deps.breakerCooldownMs ?? 60_000;
  let consecutiveFailures = 0;
  let openUntil = 0;

  // The new API uses a single URL (deps.urls[0])
  const baseUrl = deps.urls[0];

  async function attempt(url: string): Promise<UpstreamResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await doFetch(url, {
        method: 'GET',
        headers: { 'user-agent': userAgent, accept: 'application/json' },
        signal: controller.signal,
        redirect: 'follow',
      });
      if (!res.ok) throw new Error(`api HTTP ${res.status}`);
      const body = await readBodyCapped(res);
      const json = JSON.parse(body.toString('utf-8'));
      const result = parseApiResponse(json);
      if (result === null) throw new Error('api response unparseable');
      return result;
    } finally {
      clearTimeout(timer);
    }
  }

  async function run(makeUrl: () => string): Promise<{ result: UpstreamResult; urlIndex: number }> {
    if (now() < openUntil) {
      throw new UpstreamUnavailableError();
    }
    try {
      const result = await attempt(makeUrl());
      consecutiveFailures = 0;
      return { result, urlIndex: 0 };
    } catch {
      consecutiveFailures += 1;
      if (consecutiveFailures >= breakerFailureThreshold) {
        openUntil = now() + breakerCooldownMs;
      }
      throw new UpstreamUnavailableError();
    }
  }

  return {
    async post(city: string, street: string) {
      return run(() => {
        const params = new URLSearchParams({ city, street });
        return `${baseUrl}?${params.toString()}`;
      });
    },
    async get(ags: string, street: string) {
      return run(() => {
        const params = new URLSearchParams({ ags, street });
        return `${baseUrl}?${params.toString()}`;
      });
    },
    isOpen() {
      return now() < openUntil;
    },
  };
}
