import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The routes under /api, against a pretend publik. */

const SECRET = 'a-secret-that-is-long-enough-for-the-tests';
const KEY = 'pk_live_the-persons-key';

type Reply = { status?: number; body: unknown };
let claimed = false;
let replies: Record<string, Reply> = {};
let sent: { path: string; auth: string | null; body: Record<string, unknown> }[] = [];

beforeEach(() => {
  vi.resetModules();
  claimed = false;
  replies = {};
  sent = [];
  vi.stubEnv('VITE_PUBLIK', '1');
  vi.stubEnv('PUBLIK_APP_TOKEN', 'pat_test');
  vi.stubEnv('PUBLIK_INSTALL_SECRET', SECRET);
  vi.stubEnv('VERCEL', '');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = new URL(url).pathname.replace('/api/v1', '');
    sent.push({ path, auth: new Headers(init.headers).get('authorization'), body: init.body ? JSON.parse(String(init.body)) : {} });
    const reply: Reply =
      replies[path] ??
      (path === '/installs'
        ? { status: 201, body: { key: KEY } }
        : path === '/wallet'
          ? { body: { claim_state: claimed ? 'claimed' : 'anonymous', claim_url: 'https://publikhq.com/claim/x', embed_url: 'https://publikhq.com/embed/claim/x' } }
          : { body: {} });
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function request(method: string, path: string, { cookie, body, headers = {} }: { cookie?: string; body?: unknown; headers?: Record<string, string> } = {}) {
  return new Request(`https://app.cocostudy.space${path}`, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function signIn(): Promise<string> {
  const status = await import('../api/publik/status');
  const response = await status.POST(request('POST', '/api/publik/status'));
  const cookie = response.headers.get('set-cookie')!.split(';')[0];
  claimed = true;
  await status.GET(request('GET', '/api/publik/status', { cookie }));
  return cookie;
}

describe('the sign-in route', () => {
  it('does not exist on cocostudy.space', async () => {
    vi.stubEnv('VITE_PUBLIK', '');
    const { GET } = await import('../api/publik/status');
    expect((await GET(request('GET', '/api/publik/status'))).status).toBe(404);
    expect(sent).toEqual([]);
  });

  it('makes nothing at publik until the person asks to sign in', async () => {
    const { GET } = await import('../api/publik/status');
    const response = await GET(request('GET', '/api/publik/status'));
    expect(await response.json()).toEqual({ state: 'sign_in', embedUrl: null, claimUrl: null });
    expect(sent).toEqual([]);
  });

  it('gives a sign-in page and a cookie scripts cannot read, and never the key', async () => {
    const { POST } = await import('../api/publik/status');
    const response = await POST(request('POST', '/api/publik/status'));
    const text = await response.text();
    expect(JSON.parse(text)).toMatchObject({ state: 'sign_in', embedUrl: 'https://publikhq.com/embed/claim/x' });
    expect(response.headers.get('set-cookie')).toMatch(/HttpOnly; Secure; SameSite=Strict/);
    expect(text + response.headers.get('set-cookie')).not.toContain(KEY);
    expect(text).not.toContain('pat_');
  });

  it('opens the app once publik says the person signed in, and counts the visit', async () => {
    const { GET } = await import('../api/publik/status');
    const cookie = await signIn();
    expect(await (await GET(request('GET', '/api/publik/status', { cookie }))).json()).toEqual({ state: 'claimed', usage: true });
    expect(sent.filter(s => s.path === '/telemetry').map(s => s.body.event)).toEqual(['app_opened']);
    expect(sent.filter(s => s.path === '/installs')).toHaveLength(1);
  });

  it('treats a changed cookie as nobody', async () => {
    const { GET } = await import('../api/publik/status');
    const cookie = (await signIn()).replace(/=./, m => (m === '=a' ? '=b' : '=a'));
    expect(await (await GET(request('GET', '/api/publik/status', { cookie }))).json()).toMatchObject({ state: 'sign_in' });
  });

  it('refuses another website', async () => {
    const { POST } = await import('../api/publik/status');
    const response = await POST(request('POST', '/api/publik/status', { headers: { 'sec-fetch-site': 'cross-site' } }));
    expect(response.status).toBe(403);
  });

  it('stops counting when asked, and forgets the person on delete', async () => {
    const { GET, PATCH, DELETE } = await import('../api/publik/status');
    const cookie = await signIn();
    await PATCH(request('PATCH', '/api/publik/status', { cookie, body: { usage: false } }));
    expect(await (await GET(request('GET', '/api/publik/status', { cookie }))).json()).toEqual({ state: 'claimed', usage: false });
    expect((await DELETE(request('DELETE', '/api/publik/status', { cookie }))).headers.get('set-cookie')).toContain('Max-Age=0');
    const { POST } = await import('../api/ai/chat');
    expect((await POST(request('POST', '/api/ai/chat', { cookie, body: { messages: [{ role: 'user', content: 'Hi' }] } }))).status).toBe(401);
  });

  it('says it is not set up, without naming the missing secret to the visitor', async () => {
    vi.stubEnv('VERCEL', '1');
    const { GET } = await import('../api/publik/status');
    const response = await GET(request('GET', '/api/publik/status'));
    expect(response.status).toBe(503);
    expect(await response.text()).not.toMatch(/KV_|PUBLIK_/);
  });
});

describe('the AI routes', () => {
  const messages = [{ role: 'user', content: 'Notes' }];

  it('need a sign-in', async () => {
    const { POST } = await import('../api/ai/chat');
    const response = await POST(request('POST', '/api/ai/chat', { body: { messages } }));
    expect(response.status).toBe(401);
    expect(sent).toEqual([]);
  });

  it('ask publik with the person’s own key and a tier model', async () => {
    const cookie = await signIn();
    replies['/chat/completions'] = { body: { choices: [{ message: { content: ' # Guide ' }, finish_reason: 'stop' }] } };
    const { POST } = await import('../api/ai/chat');
    const response = await POST(request('POST', '/api/ai/chat', { cookie, body: { messages, model: 'vendor/expensive' } }));
    expect(await response.json()).toEqual({ text: '# Guide' });
    expect(sent.at(-1)).toMatchObject({ auth: `Bearer ${KEY}`, body: { model: 'publik-balanced', messages } });
  });

  it('pass on why credit is needed, and leave out the links', async () => {
    const cookie = await signIn();
    replies['/chat/completions'] = { status: 402, body: { error: { type: 'insufficient_credit', message: 'Empty.', why: 'Because.', features: ['Guides', 7], top_up_url: 'https://publikhq.com/x' } } };
    const { POST } = await import('../api/ai/chat');
    const response = await POST(request('POST', '/api/ai/chat', { cookie, body: { messages } }));
    expect(response.status).toBe(402);
    expect(await response.json()).toEqual({ error: { kind: 'credit', message: 'Empty.', why: 'Because.', features: ['Guides'] } });
  });

  it('do not pass off half an answer as a whole one', async () => {
    const cookie = await signIn();
    replies['/chat/completions'] = { body: { choices: [{ message: { content: 'Half' }, finish_reason: 'length' }] } };
    const { POST } = await import('../api/ai/chat');
    expect((await POST(request('POST', '/api/ai/chat', { cookie, body: { messages } }))).status).toBe(502);
  });

  it('send a recording’s size and type, but not its name', async () => {
    const cookie = await signIn();
    replies['/audio/uploads'] = { status: 201, body: { id: 'upl_1', upload_url: 'https://storage.googleapis.com/x' } };
    const { POST } = await import('../api/ai/transcribe');
    const body = { step: 'upload', bytes: 10, contentType: 'audio/mpeg', filename: 'private.mp3' };
    expect(await (await POST(request('POST', '/api/ai/transcribe', { cookie, body }))).json()).toEqual({ uploadId: 'upl_1', uploadUrl: 'https://storage.googleapis.com/x' });
    expect(JSON.stringify(sent.at(-1)!.body)).not.toContain('private');
    expect((await POST(request('POST', '/api/ai/transcribe', { cookie, body: { ...body, contentType: 'video/mp4' } }))).status).toBe(400);
  });

  it('say so when a recording only half arrived', async () => {
    const cookie = await signIn();
    replies['/audio/transcriptions'] = { status: 409, body: { error: { type: 'upload_incomplete', message: 'x' } } };
    const { POST } = await import('../api/ai/transcribe');
    const response = await POST(request('POST', '/api/ai/transcribe', { cookie, body: { step: 'start', uploadId: 'upl_1' } }));
    expect(response.status).toBe(409);
    expect((await response.json()).error.message).toMatch(/did not finish sending/);
  });

  it('ask for the one picture size publik makes', async () => {
    const cookie = await signIn();
    replies['/images/generations'] = { body: { data: [{ b64_json: 'iVBORw0KGgo=' }] } };
    const { POST } = await import('../api/ai/image');
    const response = await POST(request('POST', '/api/ai/image', { cookie, body: { prompt: 'cells' } }));
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(sent.at(-1)!.body.size).toBe('1024x1024');
  });

  it('only look up jobs that look like jobs', async () => {
    const cookie = await signIn();
    const { GET } = await import('../api/ai/transcribe');
    const before = sent.length;
    expect((await GET(request('GET', '/api/ai/transcribe?job=../wallet', { cookie }))).status).toBe(400);
    expect(sent).toHaveLength(before);
  });
});
