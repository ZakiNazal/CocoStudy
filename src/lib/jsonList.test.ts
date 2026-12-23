import { describe, expect, it } from 'vitest';
import { parseJsonList } from './jsonList';
import { joinPieces } from './pdfText';

describe('parseJsonList', () => {
  const list = [{ front: 'a [b]', back: 'c' }];
  const text = JSON.stringify(list);

  it.each([
    ['a plain list', text],
    ['a code fence', '```json\n' + text + '\n```'],
    ['a sentence around it', `Here you go:\n${text}\nGood luck!`],
    ['an object with the list in it', `{"cards": ${text}}`],
  ])('reads %s', (_, answer) => expect(parseJsonList(answer)).toEqual(list));

  it('drops anything that is not an object', () => {
    expect(parseJsonList('[1, null, {"front": "a"}]')).toEqual([{ front: 'a' }]);
  });

  it('answers null when there is no list, or half of one', () => {
    expect(parseJsonList('I cannot do that.')).toBeNull();
    expect(parseJsonList('[{"front": "a"}, {"fro')).toBeNull();
  });
});

describe('joinPieces', () => {
  it('puts a page back into lines', () => {
    expect(joinPieces([{ str: 'Light' }, { str: '  ' }, { str: 'reactions', hasEOL: true }, { str: 'happen here' }, {}])).toBe(
      'Light reactions\nhappen here',
    );
  });
});
