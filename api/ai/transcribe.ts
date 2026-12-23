import { authorize, callPublik } from '../../lib/gateway.js';
import { fail, json, readBody } from '../../lib/http.js';

/**
 * Lecture recordings. They are too big to pass through this server, so:
 * the page asks for an upload address, sends the file there itself, starts the
 * job, then asks every few seconds whether the transcript is ready.
 */

const MAX_BYTES = 2 * 1024 * 1024 * 1024;
const again = () => fail(502, { kind: 'unavailable', message: 'The recording could not be sent. Try again.' });

export async function POST(request: Request): Promise<Response> {
  const who = await authorize(request);
  if ('reply' in who) return who.reply;
  const body = await readBody(request);

  if (body?.step === 'upload') {
    const { bytes, contentType } = body;
    if (typeof bytes !== 'number' || !Number.isInteger(bytes) || bytes < 1 || typeof contentType !== 'string' || !/^audio\/[\w.+-]+$/.test(contentType)) {
      return fail(400, { kind: 'bad_request', message: 'That is not a recording CocoStudy can send.' });
    }
    if (bytes > MAX_BYTES) return fail(413, { kind: 'too_big', message: 'That recording is over 2 GB. Try a shorter one.' });
    // The file's real name stays on the person's device: it can say more than they mean to share.
    const result = await callPublik(who.key, '/audio/uploads', {
      body: { filename: 'recording', content_type: contentType, bytes },
    });
    if ('reply' in result) return result.reply;
    const { id, upload_url: uploadUrl } = result.data;
    return typeof id === 'string' && typeof uploadUrl === 'string' ? json({ uploadId: id, uploadUrl }) : again();
  }

  if (body?.step === 'start' && typeof body.uploadId === 'string' && /^upl_[\w-]+$/.test(body.uploadId)) {
    const result = await callPublik(who.key, '/audio/transcriptions', {
      body: { model: 'chirp-3', upload_id: body.uploadId, response_format: 'json' },
      timeoutMs: 60_000,
    });
    if ('reply' in result) return result.reply;
    return typeof result.data.id === 'string' ? json({ jobId: result.data.id }) : again();
  }

  return fail(400, { kind: 'bad_request', message: 'The recording could not be sent. Try again.' });
}

export async function GET(request: Request): Promise<Response> {
  const who = await authorize(request);
  if ('reply' in who) return who.reply;
  const jobId = new URL(request.url).searchParams.get('job') ?? '';
  if (!/^trx_[\w-]+$/.test(jobId)) return fail(400, { kind: 'bad_request', message: 'That transcript does not exist.' });

  const result = await callPublik(who.key, `/audio/transcriptions/${jobId}`);
  if ('reply' in result) return result.reply;
  const { status, text } = result.data;
  if (status === 'failed') return json({ status: 'failed' });
  if (status === 'completed') return json({ status: 'completed', text: typeof text === 'string' ? text : '' });
  return json({ status: 'running' });
}
