import { Command } from 'commander';

import { withCommonOptions } from '../common-options';
import { createUserAddGroupCommand } from './add-group';
import { createUserCreateCommand } from './create';
import { createUserDeleteCommand } from './delete';
import { createUserDisableCommand } from './disable';
import { createUserEnableCommand } from './enable';
import { createUserListCommand } from './list';
import { createUserRemoveGroupCommand } from './remove-group';
import { createUserResetPasswordCommand } from './reset-password';
import type { UserCommandDependencies } from './shared';

export type UserCommandGroupDependencies = UserCommandDependencies;

export function createUserCommand(deps: UserCommandGroupDependencies): Command {
  const command = new Command('user');

  command.description('Administer users in a user pool');

  command.addCommand(withCommonOptions(createUserCreateCommand(deps)));
  command.addCommand(withCommonOptions(createUserListCommand(deps)));
  command.addCommand(withCommonOptions(createUserAddGroupCommand(deps)));
  command.addCommand(withCommonOptions(createUserRemoveGroupCommand(deps)));
  command.addCommand(withCommonOptions(createUserDisableCommand(deps)));
  command.addCommand(withCommonOptions(createUserEnableCommand(deps)));
  command.addCommand(withCommonOptions(createUserResetPasswordCommand(deps)));
  command.addCommand(withCommonOptions(createUserDeleteCommand(deps)));

  return command;
}
