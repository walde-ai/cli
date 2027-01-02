import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CommandUserAccounts } from '@/cli/domain/interactors/command-user-accounts';
import { CommandUserLink } from '@/cli/domain/interactors/command-user-link';
import { CommandUserUnlink } from '@/cli/domain/interactors/command-user-unlink';
import { CommandUserUpdate } from '@/cli/domain/interactors/command-user-update';
import { getCurrentStage, withCommonOptions } from '@/cli/infra/commands/common-options';
import { createProgram } from '@/cli/infra/commands/index';
import { CredentialsRepoFactory } from '@/cli/infra/factories/credentials-repo-factory';
import { ProductionDependencyFactory } from '@/cli/infra/factories/production-dependency-factory';

/** `walde user update`, `link`, `accounts` and `unlink` inside the whole program, as `src/index.ts` builds it. */

const link = vi.spyOn(CommandUserLink.prototype, 'execute').mockResolvedValue();
const accounts = vi.spyOn(CommandUserAccounts.prototype, 'execute').mockResolvedValue();
const unlink = vi.spyOn(CommandUserUnlink.prototype, 'execute').mockResolvedValue();
const update = vi.spyOn(CommandUserUpdate.prototype, 'execute').mockResolvedValue();

async function walde(line: string): Promise<void> {
  const program = withCommonOptions(createProgram(new ProductionDependencyFactory(new CredentialsRepoFactory(getCurrentStage))));
  await program.parseAsync(line.split(' '), { from: 'user' });
}

describe('walde user update, link, accounts and unlink', () => {
  beforeEach(() => vi.clearAllMocks());

  it('hand on the name and the language of a user', async () => {
    await walde('user update --email anna@example.com --language it --name Anna --site-id s-4f2a');
    expect(update.mock.calls).toEqual([[{ email: 'anna@example.com', language: 'it', name: 'Anna', siteId: 's-4f2a', local: false }]]);
  });

  it('hand on the user, the pool, the site and what to do', async () => {
    await walde('user link --email anna@example.com --channel whatsapp --pool members --site-id s-4f2a --json');
    await walde('user accounts --id sub-1 --target staging');
    await walde('user unlink --email anna@example.com --account 01KDR6M8Q4T0V6X2Y9ZABCDEFG');

    expect(link.mock.calls).toEqual([[{ email: 'anna@example.com', channel: 'whatsapp', pool: 'members', siteId: 's-4f2a', local: false, port: 3001, json: true }]]);
    expect(accounts.mock.calls).toEqual([[{ id: 'sub-1', target: 'staging', local: false, json: false }]]);
    expect(unlink.mock.calls).toEqual([[{ email: 'anna@example.com', account: '01KDR6M8Q4T0V6X2Y9ZABCDEFG', local: false, json: false }]]);
  });

  it('act on a local pool, with the port of walde dev for the address of a code', async () => {
    await walde('user link --local --email anna@example.com --channel telegram --port 4001 --target-path /work');
    expect(link.mock.calls).toEqual([[{ email: 'anna@example.com', channel: 'telegram', local: true, targetPath: '/work', port: 4001, json: false }]]);
  });

  it('refuse a port that is none, because the link would open nothing', async () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => { throw new Error('exit'); }) as never);
    const errors: string[] = [];
    const stderr = vi.spyOn(process.stderr, 'write').mockImplementation((text) => errors.push(String(text)) > 0);
    await expect(walde('user link --local --email anna@example.com --channel telegram --port x')).rejects.toThrow('exit');
    exit.mockRestore();
    stderr.mockRestore();
    expect(errors.join('')).toContain('A port is a number from 1 to 65535.');
    expect(link).not.toHaveBeenCalled();
  });
});
