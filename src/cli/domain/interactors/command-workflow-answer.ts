import { readFileSync } from 'fs';
import { basename } from 'path';

import type { LocalAnswerFile } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { answerOf } from '@/cli/domain/interactors/case/case-command';
import { printableText } from '@/cli/domain/utils/terminal-text';

import { contentTypeOfFile } from './files-command-context';
import { onLocalCase, type LocalWorkflowCommandDependencies, type LocalWorkflowCommandOptions } from './local-workflow-command';

export interface CommandWorkflowAnswerOptions extends LocalWorkflowCommandOptions {
  readonly text: string;
  /** The paths of files that the answer brings. */
  readonly file: readonly string[];
}

const MAX_FILES = 10;

/** `walde workflow answer <case> <text>`: answers the question of a local case in place of the person, or an agent step in place of the agent. */
export class CommandWorkflowAnswer {
  constructor(private readonly dependencies: LocalWorkflowCommandDependencies) {}

  async execute({ text, file, ...options }: CommandWorkflowAnswerOptions): Promise<void> {
    if (text.trim() === '' && file.length === 0) {
      throw new UserError('An answer needs a text or a --file.');
    }
    if (file.length > MAX_FILES) {
      throw new UserError(`An answer can have ${MAX_FILES} files.`);
    }
    const files = file.map(readAnswerFile);
    await onLocalCase(this.dependencies, options, async ({ params, name }, workflows) => {
      const { step, person } = await answerOf(workflows.answer({ case: params, text, files }));
      this.dependencies.presenter.presentAnswered({ name, step, person });
    });
  }
}

function readAnswerFile(path: string): LocalAnswerFile {
  const contentType = contentTypeOfFile(path);
  if (contentType === null) {
    throw new UserError(`Cannot tell the content type of '${printableText(path)}'.`);
  }
  try {
    return { name: basename(path), contentType, contents: readFileSync(path) };
  } catch (error) {
    throw new UserError(`Cannot read '${printableText(path)}': ${error instanceof Error ? error.message : String(error)}`);
  }
}
