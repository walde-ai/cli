import * as fs from 'fs';
import * as path from 'path';

import { LOCAL_DEV_SERVER_PORT, WaldeConfigurationError, type LocalDevProject, type LocalWorkflowsFuture } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { CaseTargetOptions, LocalCaseTarget } from '@/cli/domain/ports/out/case-target';
import type { IWaitClock } from '@/cli/domain/ports/out/wait-clock';

export interface ResolveLocalCaseTargetDependencies {
  readonly clock: IWaitClock;
  /** The directory of the project around the current one, or null. */
  readonly findProjectRoot: () => Promise<string | null>;
  readonly connect: (port: number) => LocalWorkflowsFuture;
}

/** `walde dev` restarts at every change of a file, so a command that comes in between waits for it. */
const SERVER_WAIT_MS = 5_000;
const RETRY_MS = 250;

/** The cases of the running `walde dev`, once it is certain that it serves this project. */
export class ResolveLocalCaseTarget {
  constructor(private readonly dependencies: ResolveLocalCaseTargetDependencies) {}

  async resolve({ siteId, target, targetPath, port = LOCAL_DEV_SERVER_PORT }: CaseTargetOptions): Promise<LocalCaseTarget> {
    if (siteId !== undefined || target !== undefined) {
      throw new UserError('Cannot combine --local with --target or --site-id.');
    }
    const root = await this.projectRoot(targetPath);
    const workflows = this.dependencies.connect(port);
    checkProject(await this.projectOf(workflows), { root, port });
    return { siteId: null, cases: () => workflows.cases(), case: (params) => workflows.case(params), workflows };
  }

  private async projectRoot(targetPath: string | undefined): Promise<string> {
    const root = targetPath === undefined || targetPath.trim() === '' ? await this.dependencies.findProjectRoot() : path.resolve(targetPath);
    if (root === null) {
      throw new UserError('No walde.json found in current directory or any parent directory. Run `walde init` first or pass --target-path.');
    }
    return fs.existsSync(root) ? fs.realpathSync(root) : root;
  }

  private async projectOf(workflows: LocalWorkflowsFuture): Promise<LocalDevProject> {
    const { clock } = this.dependencies;
    const until = clock.now() + SERVER_WAIT_MS;
    for (;;) {
      const answer = await workflows.project().resolve();
      if (answer.isOk()) {
        return answer.unwrap();
      }
      const error = answer.unwrapErr();
      if (!(error instanceof WaldeConfigurationError) || clock.now() >= until) {
        throw new UserError(error.message);
      }
      await clock.sleep(RETRY_MS);
    }
  }
}

function checkProject(project: LocalDevProject, { root, port }: { readonly root: string; readonly port: number }): void {
  if (project.kind === 'older') {
    throw new UserError('The @walde.ai/sdk of this project does not run workflows locally. Update it in dev/cloud.');
  }
  if (project.root !== root) {
    throw new UserError(`The dev server on port ${port} serves ${project.root}, not this project. Pass --port.`);
  }
  if (!project.workflows) {
    throw new UserError('This copy of @walde.ai/sdk has no workflow engine. Install it again in dev/cloud.');
  }
}
