import type { WaldeCaseAttempt } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';

/** Where an attempt stands in its run: the visit of the step, the item of the list, and the number within both. */
export type AttemptPlace = Pick<WaldeCaseAttempt, 'entry' | 'iteration' | 'attempt'>;

/** What `--attempt` asks for. */
export type AttemptChoice =
  | { readonly kind: 'last' }
  /** An attempt of the last visit and item. */
  | { readonly kind: 'number'; readonly attempt: number }
  | { readonly kind: 'exact'; readonly place: AttemptPlace };

const CHOICE = /^(?:(\d{1,9})\.(\d{1,9})\.)?(\d{1,9})$/;

/** `2`, or `7.0.2`: the attempt alone, or the visit, the item and the attempt. */
export function parseAttemptOption(option: string | undefined): AttemptChoice {
  if (option === undefined) {
    return { kind: 'last' };
  }
  const parts = CHOICE.exec(option);
  if (parts === null) {
    throw new UserError('--attempt must be a number, such as 2, or <visit>.<item>.<attempt>, such as 7.0.2.');
  }
  const [, entry, iteration, attempt] = parts;
  return entry === undefined
    ? { kind: 'number', attempt: Number(attempt) }
    : { kind: 'exact', place: { entry: Number(entry), iteration: Number(iteration), attempt: Number(attempt) } };
}

/** `7.0.2`, the exact name of an attempt. */
export function nameOfAttempt({ entry, iteration, attempt }: AttemptPlace): string {
  return `${entry}.${iteration}.${attempt}`;
}

/** The attempts by visit, item and number. A loop starts its items at nearly the same moment, so the time does not sort them. */
export function inOrderOfPlace<T extends AttemptPlace>(attempts: readonly T[]): readonly T[] {
  return [...attempts].sort((a, b) => a.entry - b.entry || a.iteration - b.iteration || a.attempt - b.attempt);
}

/** The attempt that the choice means among those of one step in their order, or null when it is not there. */
export function selectAttempt<T extends AttemptPlace>(ordered: readonly T[], choice: AttemptChoice): T | null {
  const last = ordered.at(-1);
  if (last === undefined) {
    return null;
  }
  switch (choice.kind) {
    case 'last':
      return last;
    case 'number':
      return find(ordered, { ...last, attempt: choice.attempt });
    case 'exact':
      return find(ordered, choice.place);
  }
}

function find<T extends AttemptPlace>(attempts: readonly T[], place: AttemptPlace): T | null {
  const name = nameOfAttempt(place);
  return attempts.find((attempt) => nameOfAttempt(attempt) === name) ?? null;
}
