import { MODELS } from '../../lib/publik.server.js';
import { authorize, callPublik } from '../../lib/gateway.js';
import { fail, json, readBody } from '../../lib/http.js';

/** Study guides, flashcards, quizzes and the tutor. */

const ROLES = new Set(['system', 'user', 'assistant']);
/** About 250,000 words: a long textbook chapter fits, a whole library does not. */
const MAX_CHARS = 1_500_000;

interface Message {
  role: string;
  content: string;
}

function messagesFrom(value: unknown): Message[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 200) return null;
  const messages: Message[] = [];
  for (const item of value as Partial<Message>[]) {
    if (!item || typeof item.content !== 'string' || !ROLES.has(String(item.role))) return null;
    messages.push({ role: String(item.role), content: item.content });
  }
  return messages;
}

export async function POST(request: Request): Promise<Response> {
  const who = await authorize(request);
  if ('reply' in who) return who.reply;

  const messages = messagesFrom((await readBody(request))?.messages);
  if (!messages) return fail(400, { kind: 'bad_request', message: 'There was nothing to send. Try again.' });
  if (messages.reduce((n, m) => n + m.content.length, 0) > MAX_CHARS) {
    return fail(413, { kind: 'too_big', message: 'That document is too long to read in one go. Try one part of it.' });
  }

  const result = await callPublik(who.key, '/chat/completions', {
    body: { model: MODELS.balanced, messages },
    timeoutMs: 170_000,
  });
  if ('reply' in result) return result.reply;

  const choice = (result.data.choices as { message?: { content?: unknown }; finish_reason?: string }[] | undefined)?.[0];
  const text = typeof choice?.message?.content === 'string' ? choice.message.content.trim() : '';
  if (!text || choice?.finish_reason === 'length') {
    return fail(502, { kind: 'unavailable', message: 'The AI did not finish its answer. Try again.' });
  }
  return json({ text });
}
