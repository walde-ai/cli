import { Command } from 'commander';

import { withCommonOptions } from '../common-options';
import { createCaseCancelCommand } from './cancel';
import { createCaseCommentAddCommand } from './comment-add';
import { createCaseDeleteCommand } from './delete';
import { createCaseDeleteCustomerCommand } from './delete-customer';
import { createCaseEventsCommand } from './events';
import { createCaseFileAddCommand } from './file-add';
import { createCaseFileGetCommand } from './file-get';
import { createCaseFileListCommand } from './file-list';
import { createCaseListCommand } from './list';
import { createCaseMoveCommand } from './move';
import { createCasePauseCommand } from './pause';
import { createCaseReopenCommand } from './reopen';
import { createCaseResolveCommand } from './resolve';
import { createCaseRestoreCommand } from './restore';
import { createCaseResumeCommand } from './resume';
import { createCaseSetCommand } from './set';
import type { CaseCommandGroupDependencies } from './shared';
import { createCaseShowCommand } from './show';
import { createCaseStartCommand } from './start';
import { createCaseStepCommand } from './step';
import { createCaseTakeCommand } from './take';

export type { CaseCommandGroupDependencies } from './shared';

export function createCaseCommandGroup(deps: CaseCommandGroupDependencies): Command {
  return new Command('case')
    .description('Work with the cases of a site')
    .addCommand(withCommonOptions(createCaseListCommand(deps)))
    .addCommand(withCommonOptions(createCaseShowCommand(deps)))
    .addCommand(withCommonOptions(createCaseEventsCommand(deps)))
    .addCommand(withCommonOptions(createCaseStepCommand(deps)))
    .addCommand(withCommonOptions(createCaseCommentGroup(deps)))
    .addCommand(withCommonOptions(createCaseSetCommand(deps)))
    .addCommand(withCommonOptions(createCaseTakeCommand(deps)))
    .addCommand(withCommonOptions(createCaseResolveCommand(deps)))
    .addCommand(withCommonOptions(createCaseReopenCommand(deps)))
    .addCommand(withCommonOptions(createCaseDeleteCommand(deps)))
    .addCommand(withCommonOptions(createCaseDeleteCustomerCommand(deps)))
    .addCommand(withCommonOptions(createCaseStartCommand(deps)))
    .addCommand(withCommonOptions(createCasePauseCommand(deps)))
    .addCommand(withCommonOptions(createCaseResumeCommand(deps)))
    .addCommand(withCommonOptions(createCaseCancelCommand(deps)))
    .addCommand(withCommonOptions(createCaseRestoreCommand(deps)))
    .addCommand(withCommonOptions(createCaseMoveCommand(deps)))
    .addCommand(withCommonOptions(createCaseFileGroup(deps)));
}

function createCaseCommentGroup(deps: CaseCommandGroupDependencies): Command {
  return new Command('comment')
    .description('Write in the worklog of a case')
    .addCommand(withCommonOptions(createCaseCommentAddCommand(deps)));
}

function createCaseFileGroup(deps: CaseCommandGroupDependencies): Command {
  return new Command('file')
    .description('Work with the files of a case')
    .addCommand(withCommonOptions(createCaseFileListCommand(deps)))
    .addCommand(withCommonOptions(createCaseFileGetCommand(deps)))
    .addCommand(withCommonOptions(createCaseFileAddCommand(deps)));
}
