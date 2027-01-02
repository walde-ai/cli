import { Command } from 'commander';

import { withCommonOptions } from '../common-options';
import { createUserAccountsCommand } from './accounts';
import { createUserAddGroupCommand } from './add-group';
import { createUserCreateCommand } from './create';
import { createUserDeleteCommand } from './delete';
import { createUserDisableCommand } from './disable';
import { createUserEnableCommand } from './enable';
import { createUserLinkCommand } from './link';
import { createUserListCommand } from './list';
import { createUserRemoveGroupCommand } from './remove-group';
import { createUserResetPasswordCommand } from './reset-password';
import type { UserCommandDependencies } from './shared';
import { createUserUnlinkCommand } from './unlink';
import { createUserUpdateCommand } from './update';

export type UserCommandGroupDependencies = UserCommandDependencies;

export function createUserCommand(deps: UserCommandGroupDependencies): Command {
  const command = new Command('user');

  command.description('Administer users in a user pool');

  command.addCommand(withCommonOptions(createUserCreateCommand(deps)));
  command.addCommand(withCommonOptions(createUserListCommand(deps)));
  command.addCommand(withCommonOptions(createUserUpdateCommand(deps)));
  command.addCommand(withCommonOptions(createUserAddGroupCommand(deps)));
  command.addCommand(withCommonOptions(createUserRemoveGroupCommand(deps)));
  command.addCommand(withCommonOptions(createUserDisableCommand(deps)));
  command.addCommand(withCommonOptions(createUserEnableCommand(deps)));
  command.addCommand(withCommonOptions(createUserResetPasswordCommand(deps)));
  command.addCommand(withCommonOptions(createUserDeleteCommand(deps)));
  command.addCommand(withCommonOptions(createUserLinkCommand(deps)));
  command.addCommand(withCommonOptions(createUserAccountsCommand(deps)));
  command.addCommand(withCommonOptions(createUserUnlinkCommand(deps)));

  return command;
}
