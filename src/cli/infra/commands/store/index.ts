import { Command } from 'commander';

import { withCommonOptions } from '../common-options';
import { createStoreCreateCommand, StoreCreateDependencies } from './create';
import { createStoreDeleteCommand } from './delete';
import { createStoreGetCommand } from './get';
import { createStoreListCommand, StoreBrowseDependencies } from './list';
import { createStorePutCommand } from './put';
import { createStoreScanCommand } from './scan';

export type StoreCommandGroupDependencies = {
  create: StoreCreateDependencies;
  list: StoreBrowseDependencies;
  scan: StoreBrowseDependencies;
  get: StoreBrowseDependencies;
  put: StoreBrowseDependencies;
  delete: StoreBrowseDependencies;
};

export function createStoreCommandGroup(deps: StoreCommandGroupDependencies): Command {
  const command = new Command('store');

  command.description('Manage stores');

  command.addCommand(withCommonOptions(createStoreCreateCommand(deps.create)));
  command.addCommand(withCommonOptions(createStoreListCommand(deps.list)));
  command.addCommand(withCommonOptions(createStoreScanCommand(deps.scan)));
  command.addCommand(withCommonOptions(createStoreGetCommand(deps.get)));
  command.addCommand(withCommonOptions(createStorePutCommand(deps.put)));
  command.addCommand(withCommonOptions(createStoreDeleteCommand(deps.delete)));

  return command;
}
