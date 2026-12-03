import { Command } from 'commander';
import { createPushCommand, ContentPushDependencies } from './push';
import { createListCommand, ContentListDependencies } from './list';
import { createContentPublishCommand, ContentPublishDependencies } from './publish';
import { createContentPushCustomCommand, ContentPushCustomDependencies } from './push-custom';
import { createContentDeleteCommand, ContentDeleteDependencies } from './delete';
import { createContentRestoreCommand, ContentRestoreDependencies } from './restore';
import { withCommonOptions } from '../common-options';

export type ContentCommandGroupDependencies = {
  list: ContentListDependencies;
  push: ContentPushDependencies;
  publish: ContentPublishDependencies;
  pushCustom: ContentPushCustomDependencies;
  delete: ContentDeleteDependencies;
  restore: ContentRestoreDependencies;
};

/**
 * Creates the content command group
 */
export function createContentCommand(deps: ContentCommandGroupDependencies): Command {
  const command = new Command('content');

  command
    .alias('contents')
    .description('Manage content');

  command.addCommand(withCommonOptions(createPushCommand(deps.push)));
  command.addCommand(withCommonOptions(createListCommand(deps.list)));
  command.addCommand(withCommonOptions(createContentPublishCommand(deps.publish)));
  command.addCommand(withCommonOptions(createContentPushCustomCommand(deps.pushCustom)));
  command.addCommand(withCommonOptions(createContentDeleteCommand(deps.delete)));
  command.addCommand(withCommonOptions(createContentRestoreCommand(deps.restore)));

  return command;
}

/**
 * Creates the content command group
 */
export function createContentCommandGroup(deps: ContentCommandGroupDependencies): Command {
  return createContentCommand(deps);
}
