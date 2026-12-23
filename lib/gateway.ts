import { DEFAULT_BASE_URL, keyFor } from './publik.server.js';
import { fail, guard } from './http.js';
import { readUserId } from './session.js';

/** Calls to publik API with the signed-in person's own key. The key never leaves the server. */

interface PublikError {
  type?: string;
  message?: string;
  why?: unknown;
  features?: unknown;
}

const RETRY = 'publik could not answer just now. Try again in a moment.';

/** Runs the shared checks, then finds the person's key. */
export async function authorize(request: Request): Promise<{ key: string } | { reply: Response }> {
  const stop = guard(request);
  if (stop) return { reply: stop };
  const signIn = fail(401, { kind: 'sign_in', message: 'Sign in with publik to use the AI.' });
  try {
    const userId = readUserId(request);
    const key = userId ? await keyFor(userId) : null;
    return key ? { key } : { reply: signIn };
  } catch (e) {
    return { reply: fail(503, { kind: 'unavailable', message: e instanceof Error ? e.message : RETRY }) };
  }
}

/** One call. Answers publik's response when it worked, or the reply to send back when it did not. */
export async function callPublik(
  key: string,
  path: string,
  { body, timeoutMs = 30_000 }: { body?: unknown; timeoutMs?: number } = {},
): Promise<{ data: Record<string, unknown> } | { reply: Response }> {
  let response: Response;
  try {
    response = await fetch(`${DEFAULT_BASE_URL}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: `Bearer ${key}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return { reply: fail(504, { kind: 'unavailable', message: RETRY }) };
  }

  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (response.ok && data) return { data };

  const error = (data?.error ?? {}) as PublikError;
  // No key, no body and no study material in the log: only what kind of refusal it was.
  console.error(`publik ${path.split('?')[0].replace(/trx_[\w-]+/, 'trx')} ${response.status} ${error.type ?? ''}`);
  const message = typeof error.message === 'string' && error.message ? error.message : RETRY;

  if (response.status === 402) {
    return {
      reply: fail(402, {
        kind: 'credit',
        message,
        why: typeof error.why === 'string' ? error.why : undefined,
        features: Array.isArray(error.features) ? error.features.filter((f): f is string => typeof f === 'string') : undefined,
      }),
    };
  }
  if (response.status === 401) return { reply: fail(401, { kind: 'sign_in', message: 'Sign in with publik again to use the AI.' }) };
  if (error.type === 'upload_incomplete') {
    return {
      reply: fail(409, {
        kind: 'unavailable',
        message: 'The recording did not finish sending. Check your connection and try again.',
      }),
    };
  }
  if (response.status === 413) return { reply: fail(413, { kind: 'too_big', message: 'That is too much for one go. Try a shorter part of it.' }) };
  if (response.status === 429) return { reply: fail(429, { kind: 'busy', message }) };
  if (response.status >= 500) return { reply: fail(502, { kind: 'unavailable', message: RETRY }) };
  return { reply: fail(400, { kind: 'bad_request', message }) };
}
