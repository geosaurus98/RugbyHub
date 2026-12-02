/** Rate-limited, retrying JSON fetch with typed failures. `fetchImpl`/`sleep` are injectable for tests. */
export class ProviderError extends Error {
  constructor(message: string, readonly kind: 'rate-limited' | 'unavailable' | 'bad-response' | 'unauthorised' | 'not-found', readonly status?: number) { super(message); }
}

export interface HttpOptions { /** Called with every successful response (e.g. to read quota headers). */ onResponse?: (res: Response) => void; fetchImpl?: typeof fetch; sleep?: (ms: number) => Promise<void>; minIntervalMs?: number; maxRetries?: number; baseDelayMs?: number; now?: () => number }

export function createHttp(o: HttpOptions = {}) {
  const f = o.fetchImpl ?? fetch;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = o.now ?? Date.now;
  const minInterval = o.minIntervalMs ?? 2000; // free tiers are ~30 req/min
  const maxRetries = o.maxRetries ?? 3;
  const base = o.baseDelayMs ?? 1000;
  let last = -Infinity;
  return async function getJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
      const wait = last + minInterval - now();
      if (wait > 0) await sleep(wait);
      last = now();
      let res: Response;
      try { res = await f(url, { headers }); } catch (e) {
        if (attempt >= maxRetries) throw new ProviderError(`network failure: ${(e as Error).message}`, 'unavailable');
        await sleep(base * 2 ** attempt); continue;
      }
      if (res.ok) {
        o.onResponse?.(res);
        try { return await res.json(); } catch { throw new ProviderError('response was not valid JSON', 'bad-response', res.status); }
      }
      if (res.status === 401 || res.status === 403) throw new ProviderError('credentials rejected or plan does not include this endpoint', 'unauthorised', res.status);
      if (res.status === 404) throw new ProviderError('not found', 'not-found', 404);
      const retriable = res.status === 429 || res.status >= 500;
      if (!retriable) throw new ProviderError(`unexpected status ${res.status}`, 'bad-response', res.status);
      if (attempt >= maxRetries) throw new ProviderError(res.status === 429 ? 'rate limit exceeded' : `provider unavailable (${res.status})`, res.status === 429 ? 'rate-limited' : 'unavailable', res.status);
      const ra = Number(res.headers.get('retry-after'));
      await sleep(Number.isFinite(ra) && ra > 0 ? ra * 1000 : base * 2 ** attempt);
    }
  };
}
