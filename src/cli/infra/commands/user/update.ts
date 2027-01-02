import { Command } from 'commander';

import { CommandUserUpdate } from '@/cli/domain/interactors/command-user-update';
import { Runtime } from '@/cli/infra/runtime';

import { buildUserPoolTargetResolver, type UserCommandDependencies, type UserTargetFlags, withUserTargetOptions } from './shared';

interface UserUpdateFlags extends UserTargetFlags {
  readonly email?: string;
  readonly id?: string;
  readonly name?: string;
  readonly language?: string;
}

export function createUserUpdateCommand(deps: UserCommandDependencies): Command {
  return withUserTargetOptions(new Command('update'))
    .description('Change the name or the language of a user')
    .option('--email <email>', 'Email address of the user')
    .option('--id <id>', 'User id (sub) of the user')
    .option('--name <name>', 'Display name for the user')
    .option('--language <language>', 'Language of the user, two small letters, such as it')
    .action(async ({ email, id, language, local, name, pool, siteId, target, targetPath }: UserUpdateFlags) => {
      await new Runtime().run(async () => {
        await new CommandUserUpdate(buildUserPoolTargetResolver(deps), deps.presenter)
          .execute({ email, id, language, local: local === true, name, pool, siteId, target, targetPath });
      });
    });
}
