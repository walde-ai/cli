import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WaldeAuthenticationError, WaldeError } from '@walde.ai/sdk';

import { ErrorHandler } from '../error-handler';

const HINT = '  See your access with: walde member show';

describe('an error that names a permission which the person lacks', () => {
  let printed: string[];

  beforeEach(() => {
    printed = [];
    vi.spyOn(console, 'error').mockImplementation((line: string) => void printed.push(line));
    vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  });

  afterEach(() => { vi.restoreAllMocks(); });

  it('says which command shows their access', () => {
    new ErrorHandler().handle(new WaldeAuthenticationError('You do not have permission to perform dev.ui.upload. You need code:push on this project.'));

    expect(printed).toEqual([expect.stringContaining('You need code:push on this project.'), HINT]);
    expect(process.exit).toHaveBeenCalledWith(1);
  });

  it('is the only one with that line', () => {
    new ErrorHandler().handle(new WaldeError("Project 'p-1' not found"));
    new ErrorHandler().handle(new WaldeError('You need a name on this project'));

    expect(printed).not.toContain(HINT);
  });
});
