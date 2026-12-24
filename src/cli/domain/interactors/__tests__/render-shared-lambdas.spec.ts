import { describe, expect, it } from 'vitest';

import type { CloudSharedLambda } from '@walde.ai/sdk';
import { renderSharedLambdas } from '../render-shared-lambdas';

const lambda = (runtime: string, kind: 'grouped' | 'pooled', tasks: string[], permissions: string[], secrets: string[]): CloudSharedLambda =>
  ({ runtime, kind, lambdaName: 'site-1-5f1c9a2e', tasks, permissions, secrets });

describe('renderSharedLambdas', () => {
  it('prints one aligned row per Lambda with its tasks and what they can reach', () => {
    expect(renderSharedLambdas([
      lambda('lookups', 'pooled', ['get-country', 'get-rate'], ['store countries: read'], ['RATES_TOKEN']),
      lambda('orders', 'grouped', ['get-order', 'list-orders'], ['store orders: read'], []),
      lambda('orders', 'grouped', ['create-order', 'delete-order'], ['store orders: write'], ['ERP_TOKEN']),
    ])).toBe([
      'Shared Lambdas (3):',
      '  lookups  pooled   get-country, get-rate       store countries: read; secret RATES_TOKEN',
      '  orders   grouped  get-order, list-orders      store orders: read',
      '  orders   grouped  create-order, delete-order  store orders: write; secret ERP_TOKEN',
    ].join('\n'));
  });

  it('says that a Lambda reaches nothing, and prints nothing without a shared Lambda', () => {
    expect(renderSharedLambdas([lambda('misc', 'grouped', ['ping-it'], [], [])])).toBe('Shared Lambdas (1):\n  misc  grouped  ping-it  no permissions or secrets');
    expect(renderSharedLambdas([])).toBe('');
  });
});
