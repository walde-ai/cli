import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CommandWhatsApp } from '@/cli/domain/interactors/whatsapp/command-whatsapp';
import { CommandWhatsAppReceive } from '@/cli/domain/interactors/whatsapp/command-whatsapp-receive';
import { CommandWhatsAppTemplateCreate } from '@/cli/domain/interactors/whatsapp/command-whatsapp-template-create';
import { getCurrentStage, withCommonOptions } from '@/cli/infra/commands/common-options';
import { createProgram } from '@/cli/infra/commands/index';
import { CredentialsRepoFactory } from '@/cli/infra/factories/credentials-repo-factory';
import { ProductionDependencyFactory } from '@/cli/infra/factories/production-dependency-factory';

/**
 * The `walde whatsapp` group inside the whole program, as `src/index.ts`
 * builds it: `--target` is the project's stage, and `--stage` names a
 * configuration at any position, as everywhere in the CLI.
 */

const status = vi.spyOn(CommandWhatsApp.prototype, 'status').mockResolvedValue();
const use = vi.spyOn(CommandWhatsApp.prototype, 'use').mockResolvedValue();
const release = vi.spyOn(CommandWhatsApp.prototype, 'release').mockResolvedValue();
const listTemplates = vi.spyOn(CommandWhatsApp.prototype, 'listTemplates').mockResolvedValue();
const createTemplate = vi.spyOn(CommandWhatsAppTemplateCreate.prototype, 'execute').mockResolvedValue();
const receive = vi.spyOn(CommandWhatsAppReceive.prototype, 'execute').mockResolvedValue();

async function walde(line: string): Promise<void> {
  const program = withCommonOptions(createProgram(new ProductionDependencyFactory(new CredentialsRepoFactory(getCurrentStage))));
  await program.parseAsync(line.split(' '), { from: 'user' });
}

describe('walde whatsapp', () => {
  beforeEach(() => vi.clearAllMocks());

  it('gives the number to the target, whatever the configuration', async () => {
    await walde('--stage alpha whatsapp use +390230561180 --target dev --move');
    expect(use).toHaveBeenCalledWith({ number: '+390230561180', stage: 'dev', identifier: 'default', move: true });
    expect(getCurrentStage()).toBe('alpha');
  });

  it('releases the number of the target, whatever the configuration', async () => {
    await walde('whatsapp release --target prod --stage beta --identifier bookings');
    expect(release).toHaveBeenCalledWith({ stage: 'prod', identifier: 'bookings' });
    expect(getCurrentStage()).toBe('beta');
  });

  it('gives the running walde dev the message, on its usual port and for the number "default"', async () => {
    await walde('whatsapp receive Hello --from +393335550123');
    await walde('whatsapp receive --from +393335550123 --to bookings --button yes --port 4000');
    expect(receive.mock.calls).toEqual([
      [{ text: 'Hello', from: '+393335550123', to: 'default', port: 3001 }],
      [{ text: undefined, from: '+393335550123', to: 'bookings', button: 'yes', port: 4000 }],
    ]);
  });

  it('creates a template by its name, and lists those of the target, whatever the configuration', async () => {
    await walde('whatsapp template create order-ready --target-path /project');
    await walde('whatsapp template list --target prod --stage beta');
    expect(createTemplate).toHaveBeenCalledWith({ name: 'order-ready', targetPath: '/project' });
    expect(listTemplates).toHaveBeenCalledWith({ stage: 'prod' });
    expect(getCurrentStage()).toBe('beta');
  });

  it('takes the configuration at any position', async () => {
    for (const [line, stage] of [
      ['--stage one whatsapp status', 'one'],
      ['whatsapp --stage two status', 'two'],
      ['whatsapp status --json --stage three', 'three'],
      ['whatsapp use 106 --stage four --target dev', 'four'],
    ]) {
      await walde(line);
      expect(getCurrentStage()).toBe(stage);
    }
    expect(status).toHaveBeenCalledTimes(3);
  });
});
