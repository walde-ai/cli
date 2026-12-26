import { MakeWaldeWorkspace } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { IAgentPresenter } from '@/cli/domain/ports/presenters/i-agent-presenter';

import { resolveWorkspacePath } from './resolve-workspace-path';

export interface CommandAgentProfileCreateOptions {
  /** The profile's PascalCase class name. */
  readonly name: string;
  /** The class name of the agent it runs. */
  readonly agent: string;
  readonly model: string;
  /** The size of the container; the SDK's default when absent. */
  readonly size?: string;
  readonly chatName?: string;
  readonly chatDescription?: string;
  /** Optional explicit project root; defaults to the nearest workspace root. */
  readonly targetPath?: string;
}

/** `walde agent profile create`: writes the profile through `MakeWaldeWorkspace().agentProfile(...).scaffold()`. */
export class CommandAgentProfileCreate {
  constructor(private readonly presenter: IAgentPresenter) {}

  async execute(options: CommandAgentProfileCreateOptions): Promise<void> {
    const { name, agent, model, size, chatName, chatDescription, targetPath } = options;
    if ((chatName === undefined) !== (chatDescription === undefined)) {
      throw new UserError('--chat-name and --chat-description go together.');
    }
    const path = await resolveWorkspacePath(targetPath);
    const result = await MakeWaldeWorkspace().agentProfile({
      name,
      agent,
      model,
      path,
      ...(size !== undefined ? { size } : {}),
      ...(chatName !== undefined && chatDescription !== undefined ? { chat: { name: chatName, description: chatDescription } } : {}),
    }).scaffold().resolve();
    if (result.isErr()) {
      throw new UserError(result.unwrapErr());
    }
    this.presenter.presentAgentProfileCreated(result.unwrap());
  }
}
