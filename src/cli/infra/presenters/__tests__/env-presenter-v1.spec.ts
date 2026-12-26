import { describe, it, expect, vi, afterEach } from 'vitest';
import { some } from '@walde.ai/sdk';
import type { SiteEnvironment, SiteEnvironmentPropagationState } from '@walde.ai/sdk';

import { EnvPresenterV1, PROPAGATE_HINT } from '@/cli/infra/presenters/env-presenter-v1';

/**
 * #1953: `walde env list` tells "Applying changes…", which needs nothing
 * from the user, apart from "Changes not applied", which needs a propagation.
 */

function environment(state: SiteEnvironmentPropagationState, error = ''): SiteEnvironment {
  return {
    siteId: 'yf6d5y7s4q9b4puzh80zz',
    entries: [
      { name: 'ECB_REFERENCE_RATES_URL', kind: 'variable', required: true, usedBy: ['get-rates'], configured: true, value: some('https://ecb.test/rates'), updatedAt: '2026-12-22T09:03:00.000Z' },
    ],
    propagation: { state, revision: 5, appliedRevision: state === 'APPLIED' ? 5 : 4, error },
    size: { bytes: 900, limit: 4096 },
  };
}

function printed(env: SiteEnvironment): string {
  const lines: string[] = [];
  vi.spyOn(console, 'log').mockImplementation((line?: unknown) => { lines.push(String(line ?? '')); });
  new EnvPresenterV1({ text: vi.fn(), select: vi.fn(), confirm: vi.fn(), password: vi.fn() }).presentList(env, 'Cadence (beta)');
  // eslint-disable-next-line no-control-regex
  return lines.join('\n').replace(/\u001b\[[0-9;]*m/g, '');
}

describe('EnvPresenterV1 presentList users', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('names connectors and user pools as the push does', () => {
    const env = environment('APPLIED');
    const out = printed({ ...env, entries: [{ ...env.entries[0]!, usedBy: ['connector:stripe', 'connector:stripe-refund-payment@1', 'get-rates', 'user-pool:customers'] }] });
    expect(out).toContain('connector stripe, connector stripe-refund-payment@1, get-rates, user pool customers');
  });
});

describe('EnvPresenterV1 presentList propagation state', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('says the changes are being applied, and asks for nothing, while a propagation runs', () => {
    const out = printed(environment('PENDING'));
    expect(out).toContain('Applying changes…');
    expect(out).not.toContain(PROPAGATE_HINT);
  });

  it('says the changes are not applied, with the error and the propagate command, once a propagation failed', () => {
    const out = printed(environment('FAILED', 'Propagation did not complete in time. Retry propagation to apply the latest values.'));
    expect(out).toContain('Changes not applied');
    expect(out).toContain('Propagation did not complete in time.');
    expect(out).toContain('walde env propagate');
  });

  it('names the propagate command even when the failure carries no message', () => {
    expect(printed(environment('FAILED'))).toContain(PROPAGATE_HINT);
  });

  it('prints neither once the changes are applied', () => {
    const out = printed(environment('APPLIED'));
    expect(out).toContain('Changes applied');
    expect(out).not.toContain(PROPAGATE_HINT);
  });
});
