import type { PublikStore, PublikUser } from './publik.server.js';

/**
 * publik records in Redis, over its REST API: one row per person, holding their
 * publik key. The key is a secret, so a row is only ever read on the server.
 */

const PREFIX = 'publik:user:';
/** A row nobody has used for this long goes away by itself. Matches the cookie. */
const TTL_S = 400 * 24 * 60 * 60;

/** Vercel's marketplace has used both pairs of names. */
export function redisConfig(): { url: string; token: string } | null {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url, token } : null;
}

export function redisStore({ url, token }: { url: string; token: string }): PublikStore {
  const run = async (command: (string | number)[]): Promise<unknown> => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(8_000),
    }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { result?: unknown } | null;
    // Said to a person by the gate, so it names no database and no address.
    if (!response?.ok || !body) throw new Error('CocoStudy could not check your sign-in. Try again in a moment.');
    return body.result;
  };

  return {
    async get(userId) {
      const row = await run(['GET', PREFIX + userId]);
      return typeof row === 'string' ? (JSON.parse(row) as PublikUser) : null;
    },
    async set(userId, user) {
      await run(['SET', PREFIX + userId, JSON.stringify(user), 'EX', TTL_S]);
    },
    async delete(userId) {
      await run(['DEL', PREFIX + userId]);
    },
  };
}
