import { afterEach, describe, expect, it, vi } from 'vitest';
import { transcribe } from './publik';

const recording = new Blob(['sound'], { type: 'audio/webm;codecs=opus' });
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

afterEach(() => vi.unstubAllGlobals());

/** Answers each step in turn. Sending the file always looks like a failure, as it does in a browser. */
function server(start: Response, jobs: (Response | Error)[]) {
  const sentTypes: (string | null)[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    if (url.startsWith('https://storage')) {
      sentTypes.push(new Headers(init.headers).get('content-type'));
      throw new TypeError('Failed to fetch');
    }
    if (url.includes('?job=')) {
      const next = jobs.shift()!;
      if (next instanceof Error) throw next;
      return next;
    }
    return String(init.body).includes('"upload"') ? reply({ uploadId: 'upl_1', uploadUrl: 'https://storage/x' }) : start;
  });
  return sentTypes;
}

describe('transcribe', () => {
  it('carries on when the reply to the upload cannot be read, and waits out a dropped connection', async () => {
    const types = server(reply({ jobId: 'trx_1' }), [reply({ status: 'running' }), new TypeError('offline'), reply({ status: 'completed', text: ' Hello. ' })]);
    expect(await transcribe(recording, 0)).toBe('Hello.');
    expect(types).toEqual(['audio/webm']);
  });

  it('passes on that the file did not arrive', async () => {
    server(reply({ error: { kind: 'unavailable', message: 'The recording did not finish sending.' } }, 409), []);
    await expect(transcribe(recording, 0)).rejects.toThrow('did not finish sending');
  });

  it('says when nobody spoke', async () => {
    server(reply({ jobId: 'trx_1' }), [reply({ status: 'completed', text: '' })]);
    await expect(transcribe(recording, 0)).rejects.toThrow('No speech');
  });
});
