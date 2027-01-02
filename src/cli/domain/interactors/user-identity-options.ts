import type { UserPoolIdentity } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';

export interface UserIdentityFlagInput {
  readonly email?: string;
  readonly id?: string;
}

export interface ParsedUserIdentityFlag {
  readonly identity: UserPoolIdentity;
  readonly label: string;
}

/**
 * Enforces the CLI selector rule: every user command except `create` and `list`
 * takes exactly one of `--email` or `--id`.
 */
export function parseUserIdentityFlags(input: UserIdentityFlagInput): ParsedUserIdentityFlag {
  const hasEmail = input.email !== undefined;
  const hasId = input.id !== undefined;
  if (hasEmail && hasId) {
    throw new UserError('Specify only one of --email or --id, not both.');
  }
  if (!hasEmail && !hasId) {
    throw new UserError('Specify a user with either --email <email> or --id <id>.');
  }
  if (hasEmail) {
    return { identity: { email: input.email! }, label: input.email! };
  }
  return { identity: { id: input.id! }, label: input.id! };
}

/** The language of `--language`, refused before the command looks for the site. */
export function parseLanguageFlag(text: string | undefined): string | undefined {
  if (text !== undefined && !/^[a-z]{2}$/.test(text)) {
    throw new UserError(`"${text}" is not a language. A language is two small letters, such as it.`);
  }
  return text;
}

/**
 * Parses repeatable `--attribute <name>=<value>` entries into a string record.
 */
export function parseAttributeFlags(entries: readonly string[]): Record<string, string> {
  const attributes: Record<string, string> = {};
  for (const entry of entries) {
    const equalsIndex = entry.indexOf('=');
    if (equalsIndex <= 0) {
      throw new UserError(
        `Invalid --attribute value "${entry}": expected <name>=<value>.`,
      );
    }
    const name = entry.slice(0, equalsIndex);
    const value = entry.slice(equalsIndex + 1);
    attributes[name] = value;
  }
  return attributes;
}
