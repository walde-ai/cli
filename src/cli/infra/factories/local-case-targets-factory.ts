import { FileWorkspaceConfigRepo, MakeWaldeWorkspace } from '@walde.ai/sdk';

import { ResolveLocalCaseTarget } from '@/cli/domain/interactors/case/resolve-local-case-target';
import type { IWaitClock } from '@/cli/domain/ports/out/wait-clock';

/** The way of every command to the cases of `walde dev`. */
export function createLocalCaseTargets(clock: IWaitClock): ResolveLocalCaseTarget {
  return new ResolveLocalCaseTarget({
    clock,
    findProjectRoot: async () => (await new FileWorkspaceConfigRepo().findWorkspaceWithRoot())?.rootPath ?? null,
    connect: (port) => MakeWaldeWorkspace().localWorkflows({ port }),
  });
}
