import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CommandLinkedAccount } from '@/cli/domain/interactors/linked-account/command-linked-account';
import { getCurrentStage, withCommonOptions } from '@/cli/infra/commands/common-options';
import { createProgram } from '@/cli/infra/commands/index';
import { CredentialsRepoFactory } from '@/cli/infra/factories/credentials-repo-factory';
import { ProductionDependencyFactory } from '@/cli/infra/factories/production-dependency-factory';

/** The `walde linked-account` group inside the whole program, as `src/index.ts` builds it. */

const list = vi.spyOn(CommandLinkedAccount.prototype, 'list').mockResolvedValue();
const setAgent = vi.spyOn(CommandLinkedAccount.prototype, 'setAgent').mockResolvedValue();
const removeAgent = vi.spyOn(CommandLinkedAccount.prototype, 'removeAgent').mockResolvedValue();

async function walde(line: string): Promise<void> {
  const program = withCommonOptions(createProgram(new ProductionDependencyFactory(new CredentialsRepoFactory(getCurrentStage))));
  await program.parseAsync(line.split(' '), { from: 'user' });
}

describe('walde linked-account', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lists the accounts of the configuration, as text or as JSON', async () => {
    await walde('linked-account list --stage beta');
    await walde('linked-account list --json');

    expect(list.mock.calls).toEqual([[{ json: false }], [{ json: true }]]);
    expect(getCurrentStage()).toBe('beta');
  });

  it('hands on the account, the agent and the policy', async () => {
    await walde('linked-account set-agent 393331234567 --profile orders-chat --policy exclusive');
    await walde('linked-account set-agent 393331234567 --project p-shop --profile orders-chat --policy open --channel telegram --json');

    expect(setAgent.mock.calls).toEqual([
      [{ account: '393331234567', profile: 'orders-chat', policy: 'exclusive', json: false }],
      [{ account: '393331234567', project: 'p-shop', profile: 'orders-chat', policy: 'open', channel: 'telegram', json: true }],
    ]);
  });

  it('hands on the account that goes back to Walde', async () => {
    await walde('linked-account remove-agent 7120045511 --channel telegram');

    expect(removeAgent.mock.calls).toEqual([[{ account: '7120045511', channel: 'telegram', json: false }]]);
  });
});
