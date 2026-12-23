import { ensureUser, setUsage, trackActive, type UserState } from '../../lib/publik.server.js';
import { fail, guard, json, readBody, store } from '../../lib/http.js';
import { clearedCookie, newUserId, readUserId, sessionCookie } from '../../lib/session.js';

/** The sign-in gate's route. What the page gets back never holds a key. */

async function describe(userId: string, state: UserState) {
  if (state.state === 'sign_in') return { state: state.state, embedUrl: state.embedUrl, claimUrl: state.claimUrl };
  if (state.state === 'unreachable') return { state: state.state, message: state.message };
  await trackActive(userId);
  const row = await store().get(userId).catch(() => null);
  return { state: state.state, usage: row?.usage !== false };
}

/** Is this browser signed in? Asking makes nothing, so a crawler never leaves a record behind. */
export async function GET(request: Request): Promise<Response> {
  const stop = guard(request);
  if (stop) return stop;
  const userId = readUserId(request);
  if (!userId) return json({ state: 'sign_in', embedUrl: null, claimUrl: null });
  return json(await describe(userId, await ensureUser(userId)));
}

/** The person pressed Sign in with publik: get them a sign-in page of their own. */
export async function POST(request: Request): Promise<Response> {
  const stop = guard(request);
  if (stop) return stop;
  const known = readUserId(request);
  const userId = known ?? newUserId();
  const state = await ensureUser(userId);
  const headers: Record<string, string> =
    known || state.state === 'unreachable' ? {} : { 'set-cookie': sessionCookie(userId) };
  return json(await describe(userId, state), 200, headers);
}

/** Usage counting on or off. */
export async function PATCH(request: Request): Promise<Response> {
  const stop = guard(request);
  if (stop) return stop;
  const userId = readUserId(request);
  if (!userId) return fail(401, { kind: 'sign_in', message: 'Sign in with publik first.' });
  const body = await readBody(request);
  if (typeof body?.usage !== 'boolean') return fail(400, { kind: 'bad_request', message: 'Say whether usage is on or off.' });
  try {
    await setUsage(userId, body.usage);
  } catch (e) {
    return fail(503, { kind: 'unavailable', message: e instanceof Error ? e.message : 'Try again in a moment.' });
  }
  return json({ usage: body.usage });
}

/** Forget this browser: its record, its publik key and its cookie. */
export async function DELETE(request: Request): Promise<Response> {
  const stop = guard(request);
  if (stop) return stop;
  const userId = readUserId(request);
  try {
    if (userId) await store().delete(userId);
  } catch (e) {
    return fail(503, { kind: 'unavailable', message: e instanceof Error ? e.message : 'Try again in a moment.' });
  }
  return json({ state: 'sign_in' }, 200, { 'set-cookie': clearedCookie() });
}
