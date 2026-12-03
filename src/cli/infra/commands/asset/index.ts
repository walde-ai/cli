import { Command } from 'commander';

import { createAssetPushCommand, AssetPushDependencies } from './push';
import { createAssetListCommand, AssetListDependencies } from './list';
import { createAssetDeleteCommand, AssetDeleteDependencies } from './delete';
import { createAssetRenameCommand, AssetRenameDependencies } from './rename';
import { withCommonOptions } from '../common-options';

export type AssetCommandGroupDependencies = {
  push: AssetPushDependencies;
  list: AssetListDependencies;
  delete: AssetDeleteDependencies;
  rename: AssetRenameDependencies;
};

export function createAssetCommandGroup(deps: AssetCommandGroupDependencies): Command {
  const assetCommand = new Command('asset');
  assetCommand.alias('assets');
  assetCommand.description('Asset management commands');

  assetCommand.addCommand(withCommonOptions(createAssetPushCommand(deps.push)));
  assetCommand.addCommand(withCommonOptions(createAssetListCommand(deps.list)));
  assetCommand.addCommand(withCommonOptions(createAssetDeleteCommand(deps.delete)));
  assetCommand.addCommand(withCommonOptions(createAssetRenameCommand(deps.rename)));

  return assetCommand;
}

export { createAssetPushCommand };
