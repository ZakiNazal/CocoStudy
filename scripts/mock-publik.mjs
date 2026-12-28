// A stand-in for publik on this computer, for trying the publik version without an account or any credit.
//   npm run dev:publik          starts this and the app on http://localhost:5174
// Its sign-in page signs you in when you press the button. PUT /_mock {"credit":false} makes the AI answer 402.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

const port = Number(process.env.MOCK_PORT ?? 4600);
const origin = `http://localhost:${port}`;
const installs = new Map(); // key -> { claimed }
const uploads = new Map();
const jobs = new Map();
const state = { credit: true, down: false };
const events = [];
const reports = []; // what the bug button sent

const GUIDE = '# Photosynthesis\n\nHow plants turn light into sugar.\n\n## Learning objectives\n\n- Explain where photosynthesis happens\n\n## Light reactions\n\nThey happen in the thylakoid.\n\n- **Chlorophyll** absorbs light.\n\n## Key takeaways\n\n- Light becomes sugar.';
const CARDS = [{ front: 'What absorbs light?', back: 'Chlorophyll', term: 'Chlorophyll' }, { front: 'Where do the light reactions happen?', back: 'In the thylakoid', term: 'thylakoid' }];
const QUIZ = [{ type: 'mcq', question: 'What absorbs light?', options: ['Chlorophyll', 'Water', 'Sugar', 'Oxygen'], correctAnswerIndex: 0, explanation: 'Chlorophyll is the pigment.' }];
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const read = req => new Promise(done => {
  const chunks = [];
  req.on('data', c => chunks.push(c)).on('end', () => done(Buffer.concat(chunks)));
});

createServer(async (req, res) => {
  const url = new URL(req.url, origin);
  const body = await read(req);
  const data = (() => { try { return JSON.parse(body.toString() || '{}'); } catch { return {}; } })();
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': '*', 'access-control-allow-headers': '*' };
  const json = (status, value) => { res.writeHead(status, { 'content-type': 'application/json', ...cors }); res.end(JSON.stringify(value)); };
  const error = (status, type, message, more = {}) => json(status, { error: { type, message, ...more } });
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }

  if (url.pathname === '/_mock') { if (req.method === 'PUT') Object.assign(state, data); return json(200, { ...state, installs: installs.size, events, reports }); }
  if (url.pathname === '/api/report') {
    if (state.down) return json(503, { ok: false });
    const form = await new Response(body, { headers: { 'content-type': req.headers['content-type'] } }).formData();
    const shots = form.getAll('screenshots');
    reports.push({ ...Object.fromEntries([...form].filter(([name]) => name !== 'screenshots')), screenshots: shots.map(s => `${s.type} ${s.size}`) });
    return json(200, { ok: true, statusPath: '/reports/test' });
  }
  if (state.down) return error(503, 'gateway_unavailable', 'Down');

  if (url.pathname === '/embed.js') {
    res.writeHead(200, { 'content-type': 'text/javascript' });
    return res.end(`window.Publik = { signIn: ({ embedUrl }) => new Promise(done => {
      const box = document.createElement('div'); box.style.cssText = 'position:fixed;inset:0;z-index:99999;display:grid;place-items:center;background:#0008';
      const frame = document.createElement('iframe'); frame.src = embedUrl; frame.title = 'publik (stand-in)'; frame.style.cssText = 'width:420px;height:300px;border:0;background:#fff';
      box.append(frame); document.body.append(box);
      addEventListener('message', function on(e) { if (e.data?.source !== 'publik') return; removeEventListener('message', on); box.remove(); done({ signedIn: e.data.type === 'done' }); });
    }) };`);
  }
  if (url.pathname.startsWith('/embed/')) {
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(`<h1>Stand-in for publik</h1><button id="yes">Sign in</button> <button id="no">Close</button><script>
      yes.onclick = async () => { await fetch(location.href, { method: 'POST' }); parent.postMessage({ source: 'publik', type: 'done' }, '*'); };
      no.onclick = () => parent.postMessage({ source: 'publik', type: 'close' }, '*');</script>${req.method === 'POST' ? (() => { const i = [...installs.values()].find(x => x.code === url.pathname.split('/').pop()); if (i) i.claimed = true; if (url.pathname.includes('/plan/')) state.credit = true; return ''; })() : ''}`);
  }
  if (url.pathname.startsWith('/upload/')) { uploads.set(url.pathname.slice(8), body.length); res.writeHead(200); return res.end(); } // no CORS header on the reply, like the real one

  const path = url.pathname.replace('/api/v1', '');
  if (path === '/installs') {
    if (data.app_slug !== 'cocostudy' || !data.app_token?.startsWith('pat_')) return error(401, 'invalid_app_token', 'Bad token');
    const key = `pk_live_${randomUUID()}`;
    installs.set(key, { claimed: false, code: randomUUID() });
    return json(201, { key });
  }
  const me = installs.get((req.headers.authorization ?? '').replace('Bearer ', ''));
  if (!me) return error(401, 'invalid_api_key', 'Unknown key');
  if (path === '/telemetry') { events.push(data.event); return json(202, {}); }
  if (path === '/wallet') {
    return json(200, { claim_state: me.claimed ? 'claimed' : 'anonymous', claim_url: `${origin}/claim/${me.code}`, embed_url: `${origin}/embed/claim/${me.code}`, plan_embed_url: me.claimed ? `${origin}/embed/plan/${me.code}` : null, top_up_url: `${origin}/wallet`, plan: { kind: 'none' }, balance_micros: 0 });
  }
  if (!state.credit) return error(402, 'insufficient_credit', 'Your publik balance is empty.', { why: 'CocoStudy reads your course material and writes study tools from it.', features: ['Study guides from your notes, slides and PDFs', 'Flashcards and custom quizzes'], top_up_url: `${origin}/wallet` });
  if (path === '/chat/completions') {
    const asked = data.messages.map(m => m.content).join('\n');
    const content = asked.includes('Write a quiz on the notes') ? `Here is your quiz:\n\`\`\`json\n${JSON.stringify(QUIZ)}\n\`\`\``
      : asked.includes('flashcards for study') ? JSON.stringify(CARDS)
      : asked.includes('You are a study tutor') ? 'Chlorophyll absorbs the light.'
      : `${GUIDE}\n\n## Glossary\n\nRead: ${asked.slice(-300).replace(/\s+/g, ' ')}`;
    return json(200, { choices: [{ message: { content }, finish_reason: 'stop' }] });
  }
  if (path === '/images/generations' && data.size !== '1024x1024') return error(400, 'invalid_request', 'publik API generates images at 1024x1024.');
  if (path === '/images/generations') return json(200, { data: [{ b64_json: PNG }] });
  if (path === '/audio/uploads') { const id = `upl_${randomUUID()}`; return json(201, { id, upload_url: `${origin}/upload/${id}` }); }
  if (path === '/audio/transcriptions') {
    if (!uploads.get(data.upload_id)) return error(409, 'upload_incomplete', 'Nothing was uploaded.');
    const id = `trx_${randomUUID()}`; jobs.set(id, 0); return json(202, { id, status: 'queued' });
  }
  if (path.startsWith('/audio/transcriptions/')) {
    const id = path.split('/').pop(), reads = jobs.get(id); jobs.set(id, reads + 1);
    return json(200, reads < 1 ? { id, status: 'running' } : { id, status: 'completed', text: 'Today we talk about photosynthesis.' });
  }
  error(404, 'not_found', path);
}).listen(port, () => console.log(`Stand-in publik on ${origin}`));
