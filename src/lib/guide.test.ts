import { describe, expect, it } from 'vitest';
import {
  firstSentence,
  glossaryTerms,
  listItems,
  matchSubsection,
  readingMinutes,
  splitHeadline,
  subsections,
} from './guide';

describe('guide readers', () => {
  it('reads bullet and numbered items as plain text', () => {
    expect(listItems('- **Bold** one\n2. Two `code`\nnot a bullet\n  - nested')).toEqual([
      'Bold one',
      'Two code',
    ]);
  });

  it('highlights the part after the last dash or comma', () => {
    expect(splitHeadline('Forgetting is not the enemy — it is the mechanism.')).toEqual([
      'Forgetting is not the enemy — ',
      'it is the mechanism.',
    ]);
    expect(splitHeadline('Spacing beats cramming, because recall rebuilds memory.')[1]).toBe(
      'because recall rebuilds memory.',
    );
    expect(splitHeadline('One two three four five six')).toEqual([
      'One two three ',
      'four five six',
    ]);
  });

  it('splits ### parts and finds the one an outline item names', () => {
    const parts = subsections('intro\n### The forgetting curve\nIt drops fast. Then slows.\n### Desirable difficulty\n- a list\n\nEffort helps.');
    expect(parts.map(p => p.title)).toEqual(['The forgetting curve', 'Desirable difficulty']);
    expect(matchSubsection('Forgetting curve', parts)?.title).toBe('The forgetting curve');
    expect(matchSubsection('Something else', parts)).toBeUndefined();
    expect(firstSentence(parts[0].content)).toBe('It drops fast.');
    expect(firstSentence(parts[1].content)).toBe('Effort helps.');
  });

  it('reads glossary lines and estimates reading time', () => {
    expect(glossaryTerms('**Ease factor** — how much an interval grows.\n- **Lapse**: a miss')).toEqual([
      { term: 'Ease factor', definition: 'how much an interval grows.' },
      { term: 'Lapse', definition: 'a miss' },
    ]);
    expect(readingMinutes('word '.repeat(500))).toBe(2);
    expect(readingMinutes('short')).toBe(1);
  });
});
