import type { CaseParams } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { printableText } from '@/cli/domain/utils/terminal-text';

/** At most 15 digits, which a number holds exactly. */
const NUMBER = /^#?([1-9]\d{0,14})$/;

const ID = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/** The case that a command is about, and how its messages name it. */
export interface CaseArgument {
  readonly params: CaseParams;
  /** `#1042`, or the id as it was given. */
  readonly name: string;
}

/** `1042`, `#1042`, or the id of a case, in capitals or not. */
export function parseCaseArgument(value: string): CaseArgument {
  const number = NUMBER.exec(value);
  if (number !== null) {
    const reference = Number(number[1]);
    return { params: { reference }, name: nameOfReference(reference) };
  }
  const id = value.toUpperCase();
  if (ID.test(id)) {
    return { params: { id }, name: value };
  }
  throw new UserError(`"${printableText(value)}" is not a case. Give its number, such as 1042, or its id.`);
}

/** `#1042`, as every message names a case whose number is known. */
export function nameOfReference(reference: number): string {
  return `#${reference}`;
}
