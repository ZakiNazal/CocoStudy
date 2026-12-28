/**
 * CocoStudy on publik: the browser's half.
 *
 * Only the build made with VITE_PUBLIK=1 (app.cocostudy.space) uses any of
 * this. Everything goes through CocoStudy's own server routes under /api, which
 * hold the person's publik key; the key never reaches this code.
 */

export const PUBLIK = import.meta.env.VITE_PUBLIK === '1';

export const ORIGIN = import.meta.env.VITE_PUBLIK_ORIGIN || 'https://publikhq.com';

export type GateState =
  | { state: 'claimed'; usage: boolean }
  | { state: 'sign_in'; embedUrl: string | null; claimUrl: string | null }
  | { state: 'unreachable'; message: string };

export type PublikErrorKind =
  | 'sign_in'
  | 'credit'
  | 'busy'
  | 'too_big'
  | 'unavailable'
  | 'bad_request'
  | 'network';

export class PublikError extends Error {
  constructor(
    public readonly kind: PublikErrorKind,
    message: string,
    public readonly why?: string,
    public readonly features?: string[],
  ) {
    super(message);
    this.name = 'PublikError';
  }
}

export const NOT_REACHABLE = 'publik is not reachable. Check your connection.';

/** Sent when an AI call was refused for credit or sign-in, so one place can answer it. */
const REFUSED = 'cocostudy:publik-refused';

export function onRefused(listen: (error: PublikError) => void): () => void {
  const handler = (e: Event) => listen((e as CustomEvent<PublikError>).detail);
  window.addEventListener(REFUSED, handler);
  return () => window.removeEventListener(REFUSED, handler);
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...init });
  } catch {
    throw new PublikError('network', 'Could not reach CocoStudy. Check your connection.');
  }
  if (response.ok) return response;

  const body = (await response.json().catch(() => null)) as {
    error?: { kind?: PublikErrorKind; message?: string; why?: string; features?: string[] };
  } | null;
  const e = body?.error;
  const error = new PublikError(
    e?.kind ?? 'unavailable',
    e?.message ?? 'Something went wrong. Try again in a moment.',
    e?.why,
    e?.features,
  );
  if (path.startsWith('/api/ai/') && (error.kind === 'credit' || error.kind === 'sign_in')) {
    window.dispatchEvent(new CustomEvent(REFUSED, { detail: error }));
  }
  throw error;
}

function post(body?: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  };
}

// ---------- signing in ----------

export async function readStatus(): Promise<GateState> {
  return (await call('/api/publik/status')).json();
}

/** Makes this browser its own sign-in page. Only called when the person asks to sign in. */
export async function beginSignIn(): Promise<GateState> {
  return (await call('/api/publik/status', post())).json();
}

export async function setUsageCounting(usage: boolean): Promise<void> {
  await call('/api/publik/status', { ...post({ usage }), method: 'PATCH' });
}

export async function forgetSignIn(): Promise<void> {
  await call('/api/publik/status', { method: 'DELETE' });
}

interface PublikEmbed {
  signIn(options: { embedUrl: string }): Promise<{ signedIn: boolean }>;
}

let embedLoading: Promise<PublikEmbed> | null = null;

/** publik's own script, which draws its page in a frame over ours. Loaded the first time it is needed. */
function loadEmbed(): Promise<PublikEmbed> {
  embedLoading ??= new Promise<PublikEmbed>((resolve, reject) => {
    const failed = () => {
      embedLoading = null;
      reject(new PublikError('network', NOT_REACHABLE));
    };
    const script = document.createElement('script');
    script.src = `${ORIGIN}/embed.js`;
    script.onload = () => {
      const embed = (window as unknown as { Publik?: PublikEmbed }).Publik;
      if (embed) resolve(embed);
      else failed();
    };
    script.onerror = () => {
      script.remove();
      failed();
    };
    document.head.appendChild(script);
  });
  return embedLoading;
}

/** Shows one of publik's pages over the app. Resolves when it closes. */
export async function showPublikPage(embedUrl: string): Promise<void> {
  await (await loadEmbed()).signIn({ embedUrl });
}

/** Get a plan: the plans page, asked for now because its link only lasts half an hour. */
export async function showPlans(): Promise<void> {
  const plan = (await (await call('/api/publik/plan', post())).json()) as {
    insideUrl: string | null;
    url: string | null;
  };
  if (plan.insideUrl) return showPublikPage(plan.insideUrl);
  if (!plan.url) throw new PublikError('unavailable', NOT_REACHABLE);
  window.location.assign(plan.url);
}

// ---------- the AI ----------

export interface ChatTurn {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export async function chat(messages: ChatTurn[]): Promise<string> {
  const { text } = (await (await call('/api/ai/chat', post({ messages }))).json()) as { text: string };
  return text;
}

export async function drawImage(prompt: string): Promise<Blob> {
  return (await call('/api/ai/image', post({ prompt }))).blob();
}

const POLL_MS = 10_000;
/** Long enough for a recording of several hours. */
const GIVE_UP_MS = 60 * 60_000;
const wait = (ms: number) => new Promise(done => setTimeout(done, ms));

/** The words in a recording. The file goes straight to publik's storage, not through CocoStudy. */
export async function transcribe(file: Blob, pollMs = POLL_MS): Promise<string> {
  // "audio/webm;codecs=opus" and friends: the address is signed for the plain type.
  const contentType = file.type.split(';')[0].trim();
  const { uploadId, uploadUrl } = (await (
    await call('/api/ai/transcribe', post({ step: 'upload', bytes: file.size, contentType }))
  ).json()) as { uploadId: string; uploadUrl: string };

  // publik's storage takes the file but does not let this page read its reply, so a finished upload
  // looks the same here as a broken one. Starting the job settles it: publik refuses half a file.
  await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'content-type': contentType },
    body: file,
  }).catch(() => null);

  const { jobId } = (await (
    await call('/api/ai/transcribe', post({ step: 'start', uploadId }))
  ).json()) as { jobId: string };

  let misses = 0;
  for (const started = Date.now(); Date.now() - started < GIVE_UP_MS; ) {
    await wait(pollMs);
    try {
      const response = await call(`/api/ai/transcribe?job=${encodeURIComponent(jobId)}`);
      const job = (await response.json()) as { status: string; text?: string };
      misses = 0;
      if (job.status === 'failed') {
        throw new PublikError('bad_request', 'That recording could not be transcribed. Try it as an MP3 or M4A file.');
      }
      if (job.status === 'completed') {
        const text = job.text?.trim();
        if (!text) throw new PublikError('bad_request', 'No speech was found in that recording.');
        return text;
      }
    } catch (e) {
      // The job goes on without us, and it is already paid for: a dropped connection is worth waiting out.
      const passing = e instanceof PublikError && (e.kind === 'network' || e.kind === 'unavailable' || e.kind === 'busy');
      if (!passing || ++misses > 30) throw e;
    }
  }
  throw new PublikError('unavailable', 'The transcript is taking too long. Try a shorter recording.');
}
