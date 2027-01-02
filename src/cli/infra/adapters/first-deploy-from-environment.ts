import type { CommandPushOptions } from '@/cli/domain/interactors/command-push';

/** The environment variable that makes a `walde push` a project's first deploy: the ETags of the placeholder page, separated by commas. */
export const PUSH_PLACEHOLDER_ETAGS_ENV = 'WALDE_PUSH_PLACEHOLDER_ETAGS';

/** `true` when a first deploy publishes the platform's own starter, and no commit of a person. */
export const PUSH_IS_STARTER_ENV = 'WALDE_PUSH_IS_STARTER';

/**
 * Reads whether this push is a project's first deploy, which the platform
 * says to the deploy container. Without the variable, or with an empty one,
 * the push is an ordinary one and replaces what the site holds.
 */
export function firstDeployFromEnvironment(env: NodeJS.ProcessEnv): Pick<CommandPushOptions, 'firstDeploy'> {
  const placeholderEtags = (env[PUSH_PLACEHOLDER_ETAGS_ENV] ?? '').split(',').filter((etag) => etag !== '');
  return placeholderEtags.length === 0 ? {} : { firstDeploy: { placeholderEtags, isStarter: env[PUSH_IS_STARTER_ENV] === 'true' } };
}
