import { GoogleGenAI } from '@google/genai';
import { newCardState } from '../lib/srs';
import { getMeta } from '../lib/db';
import { describeAiError, type AiErrorKind } from '../lib/apierror';
import type { ExtractedInput } from '../lib/extract';
import { parseJsonList } from '../lib/jsonList';
import { PUBLIK, PublikError, chat, drawImage, transcribe } from './publik';
import type { ChatMessage, Flashcard, QuizQuestion, QuizOptions } from '../types';
import {
  SUMMARY_PROMPT,
  flashcardPrompt,
  customQuizPrompt,
  tutorSystemInstruction,
  imagePrompt,
} from './prompts';

const MODEL = 'gemini-3.5-flash';

/**
 * Image generation needs a dedicated image model. The text model rejects
 * `imageConfig` outright — it answers 400 "Aspect ratio is not enabled for
 * this model", which is what pointing Visualise at MODEL used to produce.
 */
const IMAGE_MODEL = 'gemini-3.1-flash-image';

export class MissingApiKeyError extends Error {
  constructor() {
    super('Add your Gemini API key in Settings to generate study sets.');
    this.name = 'MissingApiKeyError';
  }
}

export type { AiErrorKind };

export class AiError extends Error {
  constructor(
    public readonly kind: AiErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'AiError';
  }
}

let client: GoogleGenAI | null = null;
let cachedKey: string | null = null;

/** Called by useSettings whenever the stored key changes. */
export function setApiKey(key: string | null): void {
  cachedKey = key;
  client = null;
}

type Provider = 'publik' | 'own';
let cachedProvider: Provider | null = null;

/** Called by useSettings, like `setApiKey`. */
export function setProvider(provider: Provider | undefined): void {
  cachedProvider = provider ?? 'publik';
}

/** True on the publik version, unless the person chose their own key. */
export async function usesPublik(): Promise<boolean> {
  if (!PUBLIK) return false;
  cachedProvider ??= (await getMeta()).aiProvider ?? 'publik';
  return cachedProvider === 'publik';
}

async function resolveKey(): Promise<string> {
  if (cachedKey) return cachedKey;
  const meta = await getMeta();
  const key = meta.apiKey ?? import.meta.env.VITE_GEMINI_API_KEY ?? null;
  if (!key) throw new MissingApiKeyError();
  cachedKey = key;
  return key;
}

async function ai(): Promise<GoogleGenAI> {
  const key = await resolveKey();
  if (!client) client = new GoogleGenAI({ apiKey: key });
  return client;
}

function toAiError(e: unknown): AiError {
  const raw = e instanceof Error ? e.message : String(e);
  const { kind, message } = describeAiError(raw);

  // A rejected key must not stay cached, or every later call reuses it.
  if (kind === 'invalid-key') {
    client = null;
    cachedKey = null;
  }

  return new AiError(kind, message);
}

/** Rethrows our own error types untouched, wraps anything else. */
function rethrow(e: unknown): never {
  throw e instanceof AiError || e instanceof MissingApiKeyError || e instanceof PublikError
    ? e
    : toAiError(e);
}

/** A list asked of publik's chat, which answers in text rather than to a schema. */
async function listFromPublik(prompt: string): Promise<Record<string, unknown>[]> {
  const list = parseJsonList(await chat([{ role: 'user', content: prompt }]));
  if (!list || list.length === 0) {
    throw new AiError('unknown', 'The AI’s answer could not be read. Try again.');
  }
  return list;
}

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

/** A question the quiz can show and mark. A chat model sometimes leaves a part out. */
function isUsableQuestion(q: Record<string, unknown>): boolean {
  if (!isText(q.question)) return false;
  if (q.type === 'essay') return true;
  return (
    Array.isArray(q.options) &&
    q.options.length >= 2 &&
    q.options.every(o => typeof o === 'string') &&
    Number.isInteger(q.correctAnswerIndex) &&
    (q.correctAnswerIndex as number) >= 0 &&
    (q.correctAnswerIndex as number) < q.options.length
  );
}

function toFlashcards(items: { front: string; back: string; term?: string }[]): Flashcard[] {
  const now = new Date();
  return items.map((card, i) => ({
    id: `card-${i}-${now.getTime()}`,
    front: card.front,
    back: card.back,
    term: card.term?.trim() || undefined,
    srs: newCardState(now),
  }));
}

export async function generateSummary(input: ExtractedInput): Promise<string> {
  try {
    if (await usesPublik()) {
      if (input.kind === 'inline') throw new AiError('unknown', 'Add that file again.');
      const material = input.kind === 'recording' ? await transcribe(input.file) : input.text;
      const guide = await chat([
        { role: 'system', content: SUMMARY_PROMPT },
        { role: 'user', content: material },
      ]);
      // Some models hand Markdown over inside a code fence, which would show as code.
      return guide.replace(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/i, '$1').trim();
    }
    if (input.kind === 'recording') throw new AiError('unknown', 'Add that recording again.');

    const parts =
      input.kind === 'text'
        ? [{ text: input.text }, { text: SUMMARY_PROMPT }]
        : [
          { inlineData: { data: input.data, mimeType: input.mimeType } },
          { text: SUMMARY_PROMPT },
        ];

    const response = await (await ai()).models.generateContent({
      model: MODEL,
      contents: { parts },
    });

    const text = response.text?.trim();
    if (!text) throw new AiError('unknown', 'Gemini returned an empty study guide.');
    return text;
  } catch (e) {
    rethrow(e);
  }
}

export async function generateFlashcards(summary: string, count = 10): Promise<Flashcard[]> {
  try {
    if (await usesPublik()) {
      const cards = (await listFromPublik(flashcardPrompt(summary, count)))
        .filter(card => isText(card.front) && isText(card.back))
        .map(card => ({
          front: card.front as string,
          back: card.back as string,
          term: typeof card.term === 'string' ? card.term : undefined,
        }));
      return toFlashcards(cards);
    }

    const response = await (await ai()).models.generateContent({
      model: MODEL,
      contents: flashcardPrompt(summary, count),
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              front: { type: 'string' },
              back: { type: 'string' },
              term: { type: 'string' },
            },
            required: ['front', 'back'],
          },
        },
      },
    });

    if (!response.text) return [];
    return toFlashcards(JSON.parse(response.text));
  } catch (e) {
    rethrow(e);
  }
}

export async function generateQuiz(summary: string): Promise<QuizQuestion[]> {
  return generateCustomQuiz(summary, { types: ['mcq'], count: 5 });
}

export async function generateCustomQuiz(
  summary: string,
  options: QuizOptions,
): Promise<QuizQuestion[]> {
  try {
    if (await usesPublik()) {
      const questions = (await listFromPublik(customQuizPrompt(summary, options))).filter(isUsableQuestion);
      if (questions.length === 0) throw new AiError('unknown', 'The AI’s quiz could not be read. Try again.');
      const madeAt = Date.now();
      return questions.map((q, i) => ({
        ...(q as unknown as Omit<QuizQuestion, 'id'>),
        explanation: isText(q.explanation) ? q.explanation : '',
        correctAnswerIndex: Number.isInteger(q.correctAnswerIndex) ? (q.correctAnswerIndex as number) : 0,
        options: Array.isArray(q.options) ? (q.options as string[]) : [],
        id: `quiz-${i}-${madeAt}`,
      }));
    }

    const response = await (await ai()).models.generateContent({
      model: MODEL,
      contents: customQuizPrompt(summary, options),
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['mcq', 'true_false', 'essay'] },
              question: { type: 'string' },
              options: { type: 'array', items: { type: 'string' } },
              correctAnswerIndex: { type: 'integer' },
              explanation: { type: 'string' },
              sampleAnswer: { type: 'string' },
              keyPoints: { type: 'array', items: { type: 'string' } },
            },
            required: ['type', 'question', 'options', 'correctAnswerIndex', 'explanation'],
          },
        },
      },
    });

    if (!response.text) return [];
    const now = Date.now();
    const parsed = JSON.parse(response.text) as Omit<QuizQuestion, 'id'>[];
    return parsed.map((q, i) => ({ ...q, id: `quiz-${i}-${now}` }));
  } catch (e) {
    rethrow(e);
  }
}

export async function chatWithContext(
  message: string,
  context: string,
  history: ChatMessage[],
): Promise<string> {
  try {
    if (await usesPublik()) {
      return await chat([
        { role: 'system', content: tutorSystemInstruction(context) },
        ...history.map(h => ({ role: h.role === 'model' ? ('assistant' as const) : ('user' as const), content: h.text })),
        { role: 'user', content: message },
      ]);
    }

    const session = (await ai()).chats.create({
      model: MODEL,
      config: { systemInstruction: tutorSystemInstruction(context) },
      history: history.map(h => ({ role: h.role, parts: [{ text: h.text }] })),
    });
    const result = await session.sendMessage({ message });
    return result.text ?? "I couldn't generate a response.";
  } catch (e) {
    rethrow(e);
  }
}

export async function generateStudyImage(topic: string): Promise<Blob | null> {
  try {
    if (await usesPublik()) return await drawImage(imagePrompt(topic));

    const response = await (await ai()).models.generateContent({
      model: IMAGE_MODEL,
      contents: { parts: [{ text: imagePrompt(topic) }] },
      config: { imageConfig: { aspectRatio: '16:9' } },
    });

    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data) {
        const binary = atob(part.inlineData.data);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return new Blob([bytes], { type: part.inlineData.mimeType ?? 'image/png' });
      }
    }
    return null;
  } catch (e) {
    rethrow(e);
  }
}
