import { shellCommand } from './shell-command';

/** Which site and which stage of the configuration a command was given, or which running `walde dev`. */
export interface GivenPlace {
  readonly siteId?: string;
  readonly target?: string;
  readonly stage?: string;
  readonly local?: boolean;
  readonly targetPath?: string;
  readonly port?: number;
}

/** A command to copy that works in the same place as the one that prints it. */
export function commandOnSite(parts: readonly string[], { siteId, target, stage, local, targetPath, port }: GivenPlace): string {
  const given = (name: string, value: string | undefined): readonly string[] => (value === undefined ? [] : [name, value]);
  const givenHere = local === true ? ['--local', ...given('--target-path', targetPath), ...given('--port', port?.toString())] : [];
  return shellCommand([...parts, ...given('--site-id', siteId), ...given('--target', target), ...given('--stage', stage), ...givenHere]);
}
