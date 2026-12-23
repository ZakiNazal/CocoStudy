import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

/**
 * Who is this browser?
 *
 * CocoStudy has no accounts, but publik needs one steady ID per person. This is
 * a random ID in a signed cookie that page scripts cannot read. It says nothing
 * about the person, and only this server can make one that checks out.
 */

const COOKIE = 'coco_publik';
/** The longest browsers keep a cookie. */
const MAX_AGE_S = 400 * 24 * 60 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function sign(id: string): string {
  const secret = process.env.PUBLIK_INSTALL_SECRET ?? '';
  if (secret.length < 32) throw new Error('PUBLIK_INSTALL_SECRET is missing or too short.');
  return createHmac('sha256', secret).update(`cocostudy-session\n${id}`).digest('base64url');
}

export function newUserId(): string {
  return randomUUID();
}

/** The person's ID, or null when there is no cookie or it was tampered with. */
export function readUserId(request: Request): string | null {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name !== COOKIE) continue;
    const [id = '', signature = ''] = rest.join('=').split('.');
    if (!UUID.test(id)) return null;
    const given = Buffer.from(signature);
    const expected = Buffer.from(sign(id));
    return given.length === expected.length && timingSafeEqual(given, expected) ? id : null;
  }
  return null;
}

const ATTRIBUTES = 'Path=/api; HttpOnly; Secure; SameSite=Strict';

export function sessionCookie(id: string): string {
  return `${COOKIE}=${id}.${sign(id)}; Max-Age=${MAX_AGE_S}; ${ATTRIBUTES}`;
}

export function clearedCookie(): string {
  return `${COOKIE}=; Max-Age=0; ${ATTRIBUTES}`;
}
