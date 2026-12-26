import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WaldeAuthenticationError, WaldeError, WaldeNetworkError, WaldeSystemError, WaldeUnexpectedError } from '@walde.ai/sdk';

import { ErrorHandler } from '../error-handler';

const HOSTILE = '\u001b[2J\u009b2K\u202e';
const OBEYED = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028-\u202e]/;

/** The answer of the platform can repeat what a stranger wrote, and it reaches the terminal with the message, the details and the cause. */
describe('an error that repeats a hostile text', () => {
  let printed: string[];

  beforeEach(() => {
    printed = [];
    vi.spyOn(console, 'error').mockImplementation((line: string) => void printed.push(line));
    vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  });

  afterEach(() => { vi.restoreAllMocks(); });

  const cause = new Error(HOSTILE);
  it.each([
    ['WaldeError', new WaldeError(HOSTILE, { answer: HOSTILE })],
    ['WaldeAuthenticationError', new WaldeAuthenticationError(HOSTILE, { answer: HOSTILE })],
    ['WaldeSystemError', new WaldeSystemError(HOSTILE, cause, { answer: HOSTILE })],
    ['WaldeNetworkError', new WaldeNetworkError(HOSTILE, cause, { answer: HOSTILE })],
    ['WaldeUnexpectedError', new WaldeUnexpectedError(HOSTILE, cause)],
    ['an error of nobody', new Error(HOSTILE)],
  ])('shows it and lets the terminal obey nothing: %s', (_, error) => {
    new ErrorHandler().handle(error);

    const output = printed.join('\n').replaceAll(/\u001b\[\d+m/g, '');
    expect(output).toContain('\\u001b[2J\\u009b2K\\u202e');
    expect(output).not.toMatch(OBEYED);
    expect(process.exit).toHaveBeenCalledWith(1);
  });

  it('still tells of a value that is no error', () => {
    new ErrorHandler().handle({ code: 'odd' });
    expect(printed).toEqual(['undefined']);
  });
});
