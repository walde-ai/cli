import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CommandStripe } from '@/cli/domain/interactors/stripe/command-stripe';
import { CommandStripeConnect } from '@/cli/domain/interactors/stripe/command-stripe-connect';
import { getCurrentStage, withCommonOptions } from '@/cli/infra/commands/common-options';
import { createProgram } from '@/cli/infra/commands/index';
import { CredentialsRepoFactory } from '@/cli/infra/factories/credentials-repo-factory';
import { ProductionDependencyFactory } from '@/cli/infra/factories/production-dependency-factory';

/**
 * The `walde stripe` group inside the whole program, as `src/index.ts` builds
 * it: `--target` is the project's stage, and `--stage` names a configuration.
 */

const connect = vi.spyOn(CommandStripeConnect.prototype, 'execute').mockResolvedValue();
const use = vi.spyOn(CommandStripe.prototype, 'use').mockResolvedValue();
const release = vi.spyOn(CommandStripe.prototype, 'release').mockResolvedValue();
const status = vi.spyOn(CommandStripe.prototype, 'status').mockResolvedValue();

async function walde(...words: string[]): Promise<void> {
  const program = withCommonOptions(createProgram(new ProductionDependencyFactory(new CredentialsRepoFactory(getCurrentStage))));
  await program.parseAsync(words, { from: 'user' });
}

describe('walde stripe', () => {
  beforeEach(() => vi.clearAllMocks());

  it('connects an account, and has no argument for a key', async () => {
    await walde('stripe', 'connect');
    await walde('stripe', 'connect', '--from-stdin');
    expect(connect.mock.calls).toEqual([[{ fromStdin: false }], [{ fromStdin: true }]]);
  });

  it('gives the account to the target, whatever the configuration', async () => {
    await walde('--stage', 'alpha', 'stripe', 'use', 'Panificio Borvano', '--target', 'dev');
    expect(use).toHaveBeenCalledWith({ account: 'Panificio Borvano', stage: 'dev', live: false, yes: false, project: undefined });
    expect(getCurrentStage()).toBe('alpha');
    await walde('stripe', 'use', 'acct_1-live', '--target', 'prod', '--live', '--yes', '--project', 'p-2');
    expect(use).toHaveBeenLastCalledWith({ account: 'acct_1-live', stage: 'prod', live: true, yes: true, project: 'p-2' });
  });

  it('releases the account of the target, and reads the stages', async () => {
    await walde('stripe', 'release', '--target', 'prod', '--stage', 'beta');
    expect(release).toHaveBeenCalledWith({ stage: 'prod', project: undefined });
    expect(getCurrentStage()).toBe('beta');
    await walde('stripe', 'status', '--json');
    expect(status).toHaveBeenCalledWith({ project: undefined, json: true });
  });
});
