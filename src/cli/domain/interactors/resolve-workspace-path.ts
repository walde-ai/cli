import * as path from 'path';

import { FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';

/** The project root a command works on: the one given, or that of the nearest `walde.json`. */
export async function resolveWorkspacePath(explicitPath?: string): Promise<string> {
  if (explicitPath !== undefined && explicitPath !== '') {
    return path.resolve(explicitPath);
  }
  const found = await new FileWorkspaceConfigRepo().findWorkspaceWithRoot();
  if (!found) {
    throw new UserError('No walde.json found in current directory or any parent directory. Run `walde init` first or pass --target-path.');
  }
  return found.rootPath;
}
