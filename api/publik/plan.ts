import { planFor } from '../../lib/publik.server.js';
import { fail, guard, json } from '../../lib/http.js';
import { readUserId } from '../../lib/session.js';

/** publik's plans page for this person. Its link lasts 30 minutes, so it is read when they press the button. */
export async function POST(request: Request): Promise<Response> {
  const stop = guard(request);
  if (stop) return stop;
  const userId = readUserId(request);
  if (!userId) return fail(401, { kind: 'sign_in', message: 'Sign in with publik first.' });
  try {
    return json(await planFor(userId));
  } catch {
    return fail(503, { kind: 'unavailable', message: 'publik is not reachable. Check your connection.' });
  }
}
