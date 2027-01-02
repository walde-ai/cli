import { describe, expect, it } from 'vitest';

import { accessHintOf } from '../access-hint';

describe('the line after a refusal', () => {
  it.each([
    'You do not have permission to perform dev.ui.upload. You need code:push on this project.',
    'You do not have permission to perform home.billing.manage. You need plan:change on the account.',
  ])('names the command that shows the access after "%s"', (message) => {
    expect(accessHintOf(message)).toBe('See your access with: walde member show');
  });

  it.each([
    'You do not have permission to perform home.case.take',
    'You need a name on this project',
    'You do not have permission to perform dev.chat.new. The person you work for needs chat:use on this project.',
  ])('says nothing after "%s"', (message) => {
    expect(accessHintOf(message)).toBeNull();
  });
});
