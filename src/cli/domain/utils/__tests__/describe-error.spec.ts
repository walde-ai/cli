import { describe, expect, it } from 'vitest';
import { WaldeUnexpectedError } from '@walde.ai/sdk';

import { describeError } from '../describe-error';

describe('describeError', () => {
  it('appends the chain of causes to the message', () => {
    const error = new WaldeUnexpectedError('Failed to request UI upload credentials', new Error('Site not found'));
    expect(describeError(error)).toBe('Failed to request UI upload credentials: Site not found');
  });

  it('shows the code of a cause without a message', () => {
    const refused = Object.assign(new Error(''), { code: 'ECONNREFUSED' });
    expect(describeError(new WaldeUnexpectedError('Failed to upload to S3', refused))).toBe('Failed to upload to S3: ECONNREFUSED');
  });

  it('renders plain errors and non-errors', () => {
    expect(describeError(new Error('boom'))).toBe('boom');
    expect(describeError('text')).toBe('text');
    expect(describeError(undefined)).toBe('Unknown error');
  });
});
