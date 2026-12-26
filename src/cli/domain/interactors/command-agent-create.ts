import { MakeWaldeWorkspace } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { IAgentPresenter } from '@/cli/domain/ports/presenters/i-agent-presenter';

import { resolveWorkspacePath } from './resolve-workspace-path';

export interface CommandAgentCreateOptions {
  /** The agent's PascalCase class name. */
  readonly name: string;
  /** Optional explicit project root; defaults to the nearest workspace root. */
  readonly targetPath?: string;
}

/** `walde agent create --name <Name>`: writes the agent through `MakeWaldeWorkspace().agent({ name, path }).scaffold()`. */
export class CommandAgentCreate {
  constructor(private readonly presenter: IAgentPresenter) {}

  async execute({ name, targetPath }: CommandAgentCreateOptions): Promise<void> {
    const path = await resolveWorkspacePath(targetPath);
    const result = await MakeWaldeWorkspace().agent({ name, path }).scaffold().resolve();
    if (result.isErr()) {
      throw new UserError(result.unwrapErr());
    }
    this.presenter.presentAgentCreated(result.unwrap());
  }
}
