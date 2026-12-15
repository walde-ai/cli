import { Command } from 'commander';

import { withCommonOptions } from '../common-options';
import { createUserPoolCreateCommand, UserPoolCreateDependencies } from './create';
import { createUserPoolListCommand, UserPoolListDependencies } from './list';

export type UserPoolCommandGroupDependencies = {
  create: UserPoolCreateDependencies;
  list: UserPoolListDependencies;
};

export function createUserPoolCommandGroup(deps: UserPoolCommandGroupDependencies): Command {
  const command = new Command('user-pool');

  command.description('Manage user pools');

  command.addCommand(withCommonOptions(createUserPoolCreateCommand(deps.create)));
  command.addCommand(withCommonOptions(createUserPoolListCommand(deps.list)));

  return command;
}
