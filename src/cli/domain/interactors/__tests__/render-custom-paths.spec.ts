import { describe, expect, it } from 'vitest';

import { renderCustomPaths } from '../render-custom-paths';

describe('renderCustomPaths', () => {
  it('prints the URL path of each API and who may call it', () => {
    expect(renderCustomPaths([
      { apiName: 'order-status', urlPath: '/_walde/api/orders/status', auth: 'required' },
      { apiName: 'stripe-webhook', urlPath: '/_walde/api/webhooks/stripe', auth: 'public' },
    ])).toBe([
      'Custom paths (2):',
      '  order-status    /_walde/api/orders/status    sign-in required',
      '  stripe-webhook  /_walde/api/webhooks/stripe  public',
    ].join('\n'));
  });

  it('prints nothing when no API declares a path', () => {
    expect(renderCustomPaths([])).toBe('');
  });
});
