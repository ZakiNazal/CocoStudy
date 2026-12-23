/**
 * The list inside a model's answer.
 *
 * Asked for a JSON array, a chat model may still wrap it in a code fence, a
 * sentence, or an object with one list in it. Answers null when no list is there.
 */
export function parseJsonList(answer: string): Record<string, unknown>[] | null {
  const candidates = [answer.trim()];
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(answer);
  if (fence) candidates.push(fence[1].trim());
  const open = answer.indexOf('[');
  const close = answer.lastIndexOf(']');
  if (open !== -1 && close > open) candidates.push(answer.slice(open, close + 1));

  for (const candidate of candidates) {
    let value: unknown;
    try {
      value = JSON.parse(candidate);
    } catch {
      continue;
    }
    const list = Array.isArray(value)
      ? value
      : value && typeof value === 'object'
        ? Object.values(value).find(Array.isArray)
        : null;
    if (list) return list.filter(item => item && typeof item === 'object' && !Array.isArray(item));
  }
  return null;
}
