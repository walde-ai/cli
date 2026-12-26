import { describe, expect, it } from 'vitest';

import { parseCaseArgument } from '@/cli/domain/entities/case/parse-case-argument';

const ID = '01KD5T7Q2M8Z4V6N3X9R1C0WBH';

describe('parseCaseArgument', () => {
  it.each([['1042'], ['#1042']])('reads %s as the number of a case', (value) => {
    expect(parseCaseArgument(value)).toEqual({ params: { reference: 1042 }, name: '#1042' });
  });

  it('reads an id, in capitals or not, and names it as it was given', () => {
    expect(parseCaseArgument(ID)).toEqual({ params: { id: ID }, name: ID });
    expect(parseCaseArgument(ID.toLowerCase())).toEqual({ params: { id: ID }, name: ID.toLowerCase() });
  });

  it('reads the longest number, which is still exact', () => {
    expect(parseCaseArgument('999999999999999')).toMatchObject({ params: { reference: 999999999999999 } });
  });

  it.each([[''], ['#'], ['0'], ['01042'], ['##1042'], [' 1042'], ['1042 '], ['-1'], ['10.5'], ['1e3'], ['1000000000000000'], [ID.slice(1)], [`#${ID}`], [ID.replace('K', 'U')]])(
    'refuses %j',
    (value) => {
      expect(() => parseCaseArgument(value)).toThrow(`"${value}" is not a case. Give its number, such as 1042, or its id.`);
    },
  );

  it('repeats a refused value without the characters that a terminal obeys', () => {
    expect(() => parseCaseArgument('\u001b[2J')).toThrow('"\\u001b[2J" is not a case.');
  });
});
