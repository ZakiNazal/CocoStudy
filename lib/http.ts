import { memoryStore, useStore, type PublikStore } from './publik.server.js';
import { redisConfig, redisStore } from './redisStore.js';

/** What every route under /api shares: the on/off switch, the checks, the replies. */

export type ErrorKind = 'sign_in' | 'credit' | 'busy' | 'too_big' | 'unavailable' | 'bad_request';

export interface ApiError {
  kind: ErrorKind;
  message: string;
  /** Why this app needs credit, in publik's words. Only on `credit`. */
  why?: string;
  features?: string[];
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

export function fail(status: number, error: ApiError): Response {
  return json({ error }, status);
}

let chosen: PublikStore | null = null;

/** The one store this server uses. publik's module gets the same one. */
export function store(): PublikStore {
  if (!chosen) {
    const config = redisConfig();
    chosen = config ? redisStore(config) : memoryStore();
    useStore(chosen);
  }
  return chosen;
}

function missingSettings(): string[] {
  const missing: string[] = [];
  if (!process.env.PUBLIK_APP_TOKEN) missing.push('PUBLIK_APP_TOKEN');
  if ((process.env.PUBLIK_INSTALL_SECRET ?? '').length < 32) missing.push('PUBLIK_INSTALL_SECRET (32 characters or more)');
  // On Vercel every instance has its own memory, so without Redis people would be signed out at random.
  if (process.env.VERCEL && !redisConfig()) missing.push('a Redis database (KV_REST_API_URL and KV_REST_API_TOKEN)');
  return missing;
}

function fromThisSite(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const origin = request.headers.get('origin');
  return !origin || origin === new URL(request.url).origin;
}

/** Run first in every route. A reply means stop here; null means go on. */
export function guard(request: Request): Response | null {
  // cocostudy.space is built from the same code without the switch, and has no publik at all.
  if (process.env.VITE_PUBLIK !== '1') return new Response('Not found', { status: 404 });
  if (!fromThisSite(request)) return fail(403, { kind: 'bad_request', message: 'Open CocoStudy itself to do that.' });
  const missing = missingSettings();
  if (missing.length > 0) {
    console.error(`publik is not set up. Missing: ${missing.join(', ')}`);
    return fail(503, { kind: 'unavailable', message: 'CocoStudy’s sign-in is not set up yet. Try again later.' });
  }
  store();
  return null;
}

/** The request's JSON object, or null when it is not one. */
export async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const body = (await request.json().catch(() => null)) as unknown;
  return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
}
