import type { SiteVersionRef } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { printableText } from '@/cli/domain/utils/terminal-text';

/** At most 15 digits, which a number holds exactly. */
const VERSION = /^(?:(task|agent):)?([^\s:@]+)@([1-9]\d{0,14})$/;

/** `create-order@7`, or `agent:support@14`: a name without a kind is a task. */
export function parseVersionArgument(value: string): SiteVersionRef {
  const parts = VERSION.exec(value);
  if (parts === null) {
    throw new UserError(`"${printableText(value)}" is not a version. Give the name and the number, such as create-order@7, or agent:support@14 for an agent.`);
  }
  const [, kind, name, version] = parts;
  return { kind: kind === 'agent' ? 'agent' : 'task', name, version: Number(version) };
}

/** The form that `parseVersionArgument` reads. */
export function nameOfVersion({ kind, name, version }: SiteVersionRef): string {
  return `${kind === 'agent' ? 'agent:' : ''}${name}@${version}`;
}
