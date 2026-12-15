import { Command } from 'commander';

import { FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { CommandStoreScan } from '@/cli/domain/interactors/command-store-scan';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { Runtime } from '@/cli/infra/runtime';
import type { StoreBrowseDependencies } from './list';

function parseLimitOption(raw: string | undefined): number | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (!/^\d+$/.test(raw)) {
    throw new UserError('--limit must be an integer from 1 to 100.');
  }
  return Number.parseInt(raw, 10);
}

export function createStoreScanCommand(deps: StoreBrowseDependencies): Command {
  const command = new Command('scan');

  command
    .description('Scan documents in a store')
    .argument('<store>', 'Store name')
    .option('--limit <n>', 'Maximum documents per page (1-100, default: 50)')
    .option('--cursor <cursor>', 'Pagination cursor from a previous page')
    .option('--search <text>', 'Case-insensitive substring filter across top-level string attributes')
    .option('--json', 'Print the page as JSON ({ items, nextCursor })')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)')
    .action(
      async (
        storeName: string,
        options: {
          limit?: string;
          cursor?: string;
          search?: string;
          json?: boolean;
          siteId?: string;
          target?: string;
        },
      ) => {
        const runtime = new Runtime();
        await runtime.run(async () => {
          const interactor = new CommandStoreScan(
            deps.credentialsProvider,
            deps.presenter,
            new FileWorkspaceConfigRepo(),
            new ResolveTarget(deps.projectRepository),
            deps.configLoader,
          );
          await interactor.execute({
            storeName,
            limit: parseLimitOption(options.limit),
            cursor: options.cursor,
            search: options.search,
            json: options.json === true,
            siteId: options.siteId,
            target: options.target,
          });
        });
      },
    );

  return command;
}
