/**
 * Reading a study guide's markdown into the pieces the notes screen draws as
 * their own blocks: the headline, the objectives checklist, the outline
 * timeline and the glossary cards. Every reader here falls back to "nothing
 * found", and the screen then shows that section as ordinary markdown, so a
 * guide written in a shape these do not expect still reads.
 */

const WORDS_PER_MINUTE = 220;

/** Markdown emphasis, code ticks and links reduced to their words. */
export function plainText(markdown: string): string {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Minutes to read, never less than one. */
export function readingMinutes(markdown: string): number {
  const words = plainText(markdown).split(' ').filter(Boolean).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

/** The top-level bullet or numbered items of a section, as plain text. */
export function listItems(markdown: string): string[] {
  return markdown
    .split(/\r?\n/)
    .map(line => /^(?:[-*+]|\d+[.)])\s+(.*)$/.exec(line))
    .filter((m): m is RegExpExecArray => m !== null)
    .map(m => plainText(m[1]))
    .filter(Boolean);
}

/**
 * Splits a headline into the lead and the part set in the highlight colour:
 * whatever follows the last dash, or failing that the last comma, or failing
 * both the final three words.
 */
export function splitHeadline(text: string): [string, string] {
  const clean = plainText(text);
  for (const mark of [' — ', ' – ', ' - ', ', ']) {
    const at = clean.lastIndexOf(mark);
    if (at > 0 && at < clean.length - mark.length) {
      return [clean.slice(0, at + mark.length), clean.slice(at + mark.length)];
    }
  }
  const words = clean.split(' ');
  if (words.length <= 4) return ['', clean];
  return [words.slice(0, -3).join(' ') + ' ', words.slice(-3).join(' ')];
}

export interface Subsection {
  title: string;
  content: string;
}

/** The `###` parts of a section, in order. */
export function subsections(markdown: string): Subsection[] {
  const parts: Subsection[] = [];
  let current: Subsection | null = null;
  for (const line of markdown.split(/\r?\n/)) {
    const heading = /^###[ \t]+(.*)$/.exec(line);
    if (heading) {
      if (current) parts.push(current);
      current = { title: heading[1].trim(), content: '' };
    } else if (current) {
      current.content += `${line}\n`;
    }
  }
  if (current) parts.push(current);
  return parts.map(p => ({ ...p, content: p.content.trim() }));
}

/** The opening sentence of a passage's first paragraph of prose. */
export function firstSentence(markdown: string): string {
  const paragraph = markdown
    .split(/\r?\n\s*\r?\n/)
    .map(p => p.trim())
    .find(p => p && !/^(?:[-*+]|\d+[.)]|#|```|\|)/.test(p));
  if (!paragraph) return '';
  const text = plainText(paragraph);
  const end = text.search(/[.!?](?:\s|$)/);
  return end === -1 ? text : text.slice(0, end + 1);
}

const normal = (s: string) =>
  s
    .toLowerCase()
    .replace(/^(the|a|an)\s+/, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');

/** The subsection an outline item names, matched loosely. */
export function matchSubsection(item: string, parts: Subsection[]): Subsection | undefined {
  const key = normal(item);
  if (!key) return undefined;
  return (
    parts.find(p => normal(p.title) === key) ??
    parts.find(p => normal(p.title).includes(key) || key.includes(normal(p.title)))
  );
}

export interface Term {
  term: string;
  definition: string;
}

/** `**Term** — definition` lines, the shape glossaries are written in. */
export function glossaryTerms(markdown: string): Term[] {
  return markdown
    .split(/\r?\n/)
    .map(line => /^\s*(?:[-*+]\s+)?\*\*(.+?)\*\*\s*[:—–-]+\s*(.+)$/.exec(line))
    .filter((m): m is RegExpExecArray => m !== null)
    .map(m => ({ term: plainText(m[1]).replace(/:$/, ''), definition: plainText(m[2]) }));
}
