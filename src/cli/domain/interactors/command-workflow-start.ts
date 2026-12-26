import type { CredentialsProvider, StartedExecution, WorkspaceConfigRepo } from '@walde.ai/sdk';

import { caseFailureOf } from '@/cli/domain/entities/case/case-failure';
import { UserError } from '@/cli/domain/exceptions';
import { answerOf } from '@/cli/domain/interactors/case/case-command';
import { ResolveCaseTarget } from '@/cli/domain/interactors/case/resolve-case-target';
import type { ResolveLocalCaseTarget } from '@/cli/domain/interactors/case/resolve-local-case-target';
import { ResolveSiteCaseTarget } from '@/cli/domain/interactors/case/resolve-site-case-target';
import type { CaseTargetOptions } from '@/cli/domain/ports/out/case-target';
import type { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IWorkflowPresenter } from '@/cli/domain/ports/presenters/i-workflow-presenter';
import { readStartState, type StartStateOptions } from './read-start-state';
import { parseJsonObject } from './parse-json-object';

export interface CommandWorkflowStartDependencies {
  readonly credentialsProvider: CredentialsProvider;
  readonly presenter: IWorkflowPresenter;
  readonly workspaceConfigRepo: WorkspaceConfigRepo;
  readonly resolveTarget: ResolveTarget;
  readonly configLoader: ILoadConfig;
  readonly localTargets: Pick<ResolveLocalCaseTarget, 'resolve'>;
}

export interface CommandWorkflowStartOptions extends StartStateOptions, CaseTargetOptions {
  workflow: string;
  intent?: string;
  title?: string;
  /** A person outside of Walde, such as by an email address. */
  requester?: string;
  requestId?: string;
  /** Starts the run as this trigger would. Only under `walde dev`. */
  trigger?: string;
  /** With `trigger`, the fields of a WhatsApp message as JSON. */
  data?: string;
  json?: boolean;
}

/** What a trigger fills in itself. */
const FILLED_BY_TRIGGER = { state: '--state', stateFile: '--state-file', intent: '--intent', title: '--title', requester: '--requester', requestId: '--request-id' } as const;

/**
 * `walde workflow start <workflow>`: starts a run on a new case, of a deployed
 * site or, with `--local`, under `walde dev`. The state is read before any
 * request; whether it fits the workflow, the platform says.
 */
export class CommandWorkflowStart {
  constructor(private readonly dependencies: CommandWorkflowStartDependencies) {}

  async execute(options: CommandWorkflowStartOptions): Promise<void> {
    if (options.trigger !== undefined) {
      await this.startFromTrigger(options, options.trigger);
      return;
    }
    if (options.data !== undefined) {
      throw new UserError('--data needs --trigger. The state of a run is given with --state.');
    }
    const state = readStartState(options);
    const { presenter, localTargets, ...context } = this.dependencies;
    const target = await new ResolveCaseTarget({ site: new ResolveSiteCaseTarget(context), local: localTargets }).resolve(options);

    const { workflow, intent, title, requester, requestId } = options;
    const result = await target.cases().startExecution({
      workflow,
      state,
      ...(intent !== undefined && { intent }),
      ...(title !== undefined && { title }),
      ...(requester !== undefined && { requester: { external: requester } }),
      ...(requestId !== undefined && { requestId }),
    }).resolve();
    if (result.isErr()) {
      presenter.presentError(result.unwrapErr().message);
      return;
    }
    this.presentStarted(options, result.unwrap());
  }

  private async startFromTrigger(options: CommandWorkflowStartOptions, triggerId: string): Promise<void> {
    if (options.local !== true) {
      throw new UserError('--trigger needs --local.');
    }
    const refused = Object.entries(FILLED_BY_TRIGGER).find(([name]) => options[name as keyof typeof FILLED_BY_TRIGGER] !== undefined);
    if (refused !== undefined) {
      throw new UserError(`Cannot combine --trigger with ${refused[1]}.`);
    }
    const data = options.data === undefined ? null : parseJsonObject(options.data);
    if (options.data !== undefined && data === null) {
      throw new UserError('--data must hold a JSON object.');
    }
    const { workflows } = await this.dependencies.localTargets.resolve(options);
    try {
      this.presentStarted(options, await answerOf(workflows.startFromTrigger({ workflow: options.workflow, triggerId, data })));
    } catch (error) {
      const failure = caseFailureOf(error, { name: null, siteId: null });
      if (failure === null) {
        throw error;
      }
      this.dependencies.presenter.presentError(failure.message);
    }
  }

  private presentStarted({ workflow, json }: CommandWorkflowStartOptions, started: StartedExecution): void {
    this.dependencies.presenter.presentStarted({ workflow, started, json: json === true });
  }
}
