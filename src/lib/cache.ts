import { redisConfigured, redisGetJson, redisSetJson } from "@/lib/redis";

/**
 * A cache with a time limit (TTL) for server code.
 *
 * Why: the flight API's free plan allows very few calls a month, so the
 * same data must not be fetched again for every visitor or every refresh.
 *
 * Two layers:
 * 1. Memory: fastest, but each server instance has its own copy. On Vercel
 *    there can be many short-lived instances, so memory alone isn't enough.
 * 2. Redis (optional, set `shared`): one copy for every instance, so 30
 *    people at a presentation share one API call. Used only when Redis is
 *    configured (see redis.ts); if Redis is down we just load the data.
 *
 * - Values are kept for `ttlMs`, then fetched again on the next request.
 * - If several requests ask for the same key at once, only one load runs
 *   and they all wait for it ("request de-duplication").
 * - Failed loads are not cached, so the next request tries again.
 */

type Entry<T> = {
  value: T;
  fetchedAt: number;
  expiresAt: number;
};

export type CacheResult<T> = {
  value: T;
  /** When the value was loaded from the API (ms since epoch). */
  fetchedAt: number;
  /** True if the value came from a cache instead of a new load. */
  hit: boolean;
};

export type CacheOptions = {
  ttlMs: number;
  /** Oldest entries are dropped from memory when it grows past this. */
  maxEntries?: number;
  /** Injectable clock, so tests can move time forward. */
  now?: () => number;
  /** A name for this cache in Redis, for example "flight". Leave out for memory only. */
  shared?: string;
};

export function createCache<T>({ ttlMs, maxEntries = 500, now = Date.now, shared }: CacheOptions) {
  const store = new Map<string, Entry<T>>();
  const pending = new Map<string, Promise<{ entry: Entry<T>; hit: boolean }>>();
  const sharedInRedis = () => shared !== undefined && redisConfigured();
  const redisKey = (key: string) => `cache:${shared}:${key}`;

  function remember(key: string, value: T, fetchedAt: number): Entry<T> {
    const entry = { value, fetchedAt, expiresAt: fetchedAt + ttlMs };
    store.delete(key); // re-insert so it counts as the newest entry
    store.set(key, entry);
    if (store.size > maxEntries) {
      // A Map keeps insertion order, so the first key is the oldest.
      const oldest = store.keys().next().value;
      if (oldest !== undefined) store.delete(oldest);
    }
    return entry;
  }

  async function loadEntry(key: string, load: () => Promise<T>) {
    // Another server instance may already have loaded it.
    if (sharedInRedis()) {
      try {
        const remote = await redisGetJson<{ value: T; fetchedAt: number }>(redisKey(key));
        if (remote && remote.fetchedAt + ttlMs > now()) {
          return { entry: remember(key, remote.value, remote.fetchedAt), hit: true };
        }
      } catch {
        // Redis is down or slow: carry on and load the data ourselves.
      }
    }

    const value = await load();
    const entry = remember(key, value, now());
    if (sharedInRedis()) {
      // Don't make the visitor wait for the save, and don't fail if it doesn't work.
      redisSetJson(redisKey(key), { value, fetchedAt: entry.fetchedAt }, ttlMs / 1000).catch(() => {});
    }
    return { entry, hit: false };
  }

  async function getOrLoad(key: string, load: () => Promise<T>): Promise<CacheResult<T>> {
    const cached = store.get(key);
    if (cached && cached.expiresAt > now()) {
      return { value: cached.value, fetchedAt: cached.fetchedAt, hit: true };
    }

    // Someone is already loading this key: wait for their result.
    const inFlight = pending.get(key);
    if (inFlight) {
      const { entry } = await inFlight;
      return { value: entry.value, fetchedAt: entry.fetchedAt, hit: true };
    }

    const loading = loadEntry(key, load);
    pending.set(key, loading);
    try {
      const { entry, hit } = await loading;
      return { value: entry.value, fetchedAt: entry.fetchedAt, hit };
    } finally {
      pending.delete(key);
    }
  }

  return {
    getOrLoad,
    /** Removes everything from memory. Used by tests. */
    clear: () => {
      store.clear();
      pending.clear();
    },
  };
}
