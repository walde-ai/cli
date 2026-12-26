import type { CheckedAgents, ScaffoldedAgent, ScaffoldedAgentProfile } from '@walde.ai/sdk';

/** The profile a check shows whole, with the agent it runs. */
export interface AgentProfileCheckedOutput {
  readonly profile: CheckedAgents['profiles'][number];
  readonly agent: CheckedAgents['agents'][number];
}

/** The agent step a check shows whole, with the profile and the agent it runs. */
export interface AgentStepCheckedOutput extends AgentProfileCheckedOutput {
  readonly step: CheckedAgents['steps'][number];
  /** What the run's first message would be; null when the check had no input. */
  readonly firstMessage: string | null;
}

/** What `walde agent` prints. */
export interface IAgentPresenter {
  presentAgentCreated(output: ScaffoldedAgent): void;
  presentAgentProfileCreated(output: ScaffoldedAgentProfile): void;
  /** One profile, as a run would see it. */
  presentAgentProfileChecked(output: AgentProfileCheckedOutput): void;
  /** One agent step, as a run would see it. */
  presentAgentStepChecked(output: AgentStepCheckedOutput): void;
  /** Every profile and every agent step of the project, by name. */
  presentAgentsChecked(output: { readonly profiles: readonly string[]; readonly steps: readonly string[] }): void;
}
