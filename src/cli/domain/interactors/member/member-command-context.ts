import { MakeWaldeAdmin } from '@walde.ai/sdk';
import type { CredentialsProvider, Result, WaldeAdmin, WaldeError } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { ProjectNameOf } from '@/cli/domain/ports/presenters/i-member-presenter';

export interface MemberCommandDependencies {
  readonly credentialsProvider: CredentialsProvider;
  readonly configLoader: ILoadConfig;
}

/** The admin client of the loaded configuration, as every command builds it. */
export async function openMemberAdmin(deps: MemberCommandDependencies): Promise<WaldeAdmin> {
  const { settings, s3ClientFactory } = await deps.configLoader.execute();
  return MakeWaldeAdmin({ credentialsProvider: deps.credentialsProvider, endpoint: settings.endpoint, clientId: settings.clientId, region: settings.region, s3ClientFactory });
}

/** The value of a chain, or its `WaldeError` thrown for the runner to print. */
export async function resolved<T>(future: { resolve(): Promise<Result<T, WaldeError>> }): Promise<T> {
  const result = await future.resolve();
  if (result.isErr()) throw result.unwrapErr();
  return result.unwrap();
}

/** The names of the projects that the person sees. */
export async function readProjectNames(walde: WaldeAdmin): Promise<ProjectNameOf> {
  const projects = await walde.projects().list().resolve();
  if (projects.isErr()) throw new UserError(projects.unwrapErr());
  const names = new Map(projects.unwrap().map(({ id, name }) => [id, name]));
  return (projectId) => names.get(projectId) ?? projectId;
}
