import { type CheckedAgents, MakeWaldeWorkspace } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { AgentProfileCheckedOutput, AgentStepCheckedOutput, IAgentPresenter } from '@/cli/domain/ports/presenters/i-agent-presenter';

import { resolveWorkspacePath } from './resolve-workspace-path';

export interface CommandAgentCheckOptions {
  /** The name of a profile's file; every profile and agent step when absent. */
  readonly profile?: string;
  /** The name of an agent step's file, instead of a profile. */
  readonly step?: string;
  /** The input of that step, as JSON. */
  readonly input?: string;
  /** Optional explicit project root; defaults to the nearest workspace root. */
  readonly targetPath?: string;
}

function profileOf({ agents, profiles }: CheckedAgents, name: string): AgentProfileCheckedOutput {
  const profile = profiles.find((candidate) => candidate.name === name);
  const agent = agents.find((candidate) => candidate.name === profile?.agent);
  if (profile === undefined || agent === undefined) {
    const known = profiles.length === 0 ? 'The project has no profile.' : `The profiles are: ${profiles.map((candidate) => candidate.name).join(', ')}.`;
    throw new UserError(`dev/cloud/src/agents has no profile "${name}". ${known}`);
  }
  return { profile, agent };
}

function stepOf(checked: CheckedAgents, name: string): AgentStepCheckedOutput {
  const step = checked.steps.find((candidate) => candidate.name === name);
  if (step === undefined) {
    const known = checked.steps.length === 0 ? 'The project has no agent step.' : `The agent steps are: ${checked.steps.map((candidate) => candidate.name).join(', ')}.`;
    throw new UserError(`dev/cloud/src/steps has no agent step "${name}". ${known}`);
  }
  if (step.inputCheck?.kind === 'invalid') {
    throw new UserError(`The input is not valid: ${step.inputCheck.text}`);
  }
  return { step, ...profileOf(checked, step.profile), firstMessage: step.inputCheck?.firstMessage ?? null };
}

function readInput(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new UserError(`--input is not JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * `walde agent check [profile] [--step <name>]`: applies the push's rules to
 * every agent of the project on this machine, and shows one profile or one
 * agent step as a run would see it.
 */
export class CommandAgentCheck {
  constructor(private readonly presenter: IAgentPresenter) {}

  async execute({ profile, step, input, targetPath }: CommandAgentCheckOptions): Promise<void> {
    if (step !== undefined && profile !== undefined) {
      throw new UserError('Name a profile or a step with --step, not both.');
    }
    if (step === undefined && input !== undefined) {
      throw new UserError('--input goes with --step, whose input it is.');
    }
    const stepInput = step !== undefined && input !== undefined ? { step, input: readInput(input) } : undefined;
    const workspace = MakeWaldeWorkspace().agents({ path: await resolveWorkspacePath(targetPath) });
    const result = await workspace.check(stepInput !== undefined ? { stepInput } : {}).resolve();
    if (result.isErr()) {
      throw new UserError(result.unwrapErr().message);
    }
    const checked = result.unwrap();
    if (step !== undefined) {
      this.presenter.presentAgentStepChecked(stepOf(checked, step));
      return;
    }
    if (profile !== undefined) {
      this.presenter.presentAgentProfileChecked(profileOf(checked, profile));
      return;
    }
    this.presenter.presentAgentsChecked({ profiles: checked.profiles.map(({ name }) => name), steps: checked.steps.map(({ name }) => name) });
  }
}
