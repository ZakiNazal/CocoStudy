import { authorize, callPublik } from '../../lib/gateway.js';
import { fail, readBody } from '../../lib/http.js';

/** Visualise: one picture for a topic, sent back as the picture itself. */

const FAILED = { kind: 'unavailable', message: 'No picture came back. Try again.' } as const;

export async function POST(request: Request): Promise<Response> {
  const who = await authorize(request);
  if ('reply' in who) return who.reply;

  const prompt = (await readBody(request))?.prompt;
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 8_000) {
    return fail(400, { kind: 'bad_request', message: 'Name a shorter topic for the picture.' });
  }

  const result = await callPublik(who.key, '/images/generations', {
    body: { model: 'gpt-image-1', prompt, size: '1024x1024', n: 1 },
    timeoutMs: 170_000,
  });
  if ('reply' in result) return result.reply;

  const image = (result.data.data as { b64_json?: unknown; url?: unknown }[] | undefined)?.[0];
  let bytes: ArrayBuffer | null = null;
  if (typeof image?.b64_json === 'string') {
    bytes = new Uint8Array(Buffer.from(image.b64_json, 'base64')).buffer;
  } else if (typeof image?.url === 'string' && image.url.startsWith('https://')) {
    const response = await fetch(image.url, { signal: AbortSignal.timeout(30_000) }).catch(() => null);
    bytes = response?.ok ? await response.arrayBuffer() : null;
  }
  if (!bytes || bytes.byteLength === 0) return fail(502, FAILED);

  const jpeg = new Uint8Array(bytes)[0] === 0xff;
  return new Response(bytes, {
    headers: { 'content-type': jpeg ? 'image/jpeg' : 'image/png', 'cache-control': 'no-store' },
  });
}
