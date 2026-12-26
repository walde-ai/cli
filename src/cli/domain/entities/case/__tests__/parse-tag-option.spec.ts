import { describe, expect, it } from 'vitest';

import { parseTagOption, parseTagOptions } from '@/cli/domain/entities/case/parse-tag-option';

describe('parseTagOption', () => {
  it('reads a key and its value, which can hold a further =', () => {
    expect(parseTagOption('order=7731')).toEqual({ key: 'order', value: '7731' });
    expect(parseTagOption('query=a=b&c=d')).toEqual({ key: 'query', value: 'a=b&c=d' });
  });

  it.each([['order'], ['=7731'], ['']])('refuses %j', (option) => {
    expect(() => parseTagOption(option)).toThrow('--tag takes <key=value>, such as order=7731.');
  });

  it('refuses a key that is given twice, because one of its values would be lost', () => {
    expect(() => parseTagOptions(['order=1', 'channel=web', 'order=2'])).toThrow('The tag "order" is given twice.');
    expect(parseTagOptions(['order=1', 'channel=web'])).toEqual([{ key: 'order', value: '1' }, { key: 'channel', value: 'web' }]);
  });
});
