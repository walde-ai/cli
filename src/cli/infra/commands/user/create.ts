import { Command } from 'commander';
import { MakeWaldeWorkspace } from '@walde.ai/sdk';

import { CommandUserCreate } from '@/cli/domain/interactors/command-user-create';
import { Runtime } from '@/cli/infra/runtime';
import {
  buildUserPoolTargetResolver,
  collectRepeatable,
  withUserTargetOptions,
  type UserCommandDependencies,
  type UserTargetFlags,
} from './shared';

interface UserCreateFlags extends UserTargetFlags {
  readonly email: string;
  readonly name?: string;
  readonly language?: string;
  readonly group: string[];
  readonly attribute: string[];
}

export function createUserCreateCommand(deps: UserCommandDependencies): Command {
  const command = withUserTargetOptions(new Command('create'));

  command
    .description('Invite a user to a user pool')
    .requiredOption('--email <email>', 'Email address of the user to invite')
    .option('--name <name>', 'Display name for the user')
    .option('--language <language>', 'Language of the user, two small letters, such as it')
    .option('--group <name>', 'Group to assign the user to (repeatable)', collectRepeatable, [])
    .option(
      '--attribute <name=value>',
      'Custom attribute value as name=value (repeatable)',
      collectRepeatable,
      [],
    )
    .action(async (options: UserCreateFlags) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandUserCreate(
          buildUserPoolTargetResolver(deps),
          deps.presenter,
          MakeWaldeWorkspace,
        );
        await interactor.execute({
          email: options.email,
          name: options.name,
          language: options.language,
          groups: options.group,
          attributes: options.attribute,
          pool: options.pool,
          siteId: options.siteId,
          target: options.target,
          local: options.local === true,
          targetPath: options.targetPath,
        });
      });
    });

  return command;
}
