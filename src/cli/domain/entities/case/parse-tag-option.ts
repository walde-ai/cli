import { UserError } from '@/cli/domain/exceptions';
import { printableText } from '@/cli/domain/utils/terminal-text';

export interface CaseTag {
  readonly key: string;
  readonly value: string;
}

/** `<key=value>`. The value goes on after a further `=`. */
export function parseTagOption(option: string): CaseTag {
  const separator = option.indexOf('=');
  if (separator < 1) {
    throw new UserError('--tag takes <key=value>, such as order=7731.');
  }
  return { key: option.slice(0, separator), value: option.slice(separator + 1) };
}

/** Every `--tag` of a command. A key that is given twice is refused, because one of its values would be lost. */
export function parseTagOptions(options: readonly string[]): readonly CaseTag[] {
  const tags = options.map(parseTagOption);
  const twice = tags.find(({ key }, index) => tags.findIndex((tag) => tag.key === key) !== index);
  if (twice !== undefined) {
    throw new UserError(`The tag "${printableText(twice.key)}" is given twice.`);
  }
  return tags;
}
