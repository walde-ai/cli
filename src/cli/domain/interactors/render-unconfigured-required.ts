import type { UnconfiguredRequiredEntry } from '@walde.ai/sdk';

/** How many users of one entry the warning names before it counts the rest. */
const MAX_USERS_SHOWN = 5;

/** A user of an entry as the push and `walde env list` name it: a task by its name, a connector as `connector <name>`, a pool's provider credential as `user pool <name>`. */
export function userLabel(usedBy: string): string {
  if (usedBy.startsWith('connector:')) {
    return `connector ${usedBy.slice('connector:'.length)}`;
  }
  return usedBy.startsWith('user-pool:') ? `user pool ${usedBy.slice('user-pool:'.length)}` : usedBy;
}

function usersOf(entry: UnconfiguredRequiredEntry): string {
  if (entry.usedBy.length === 0) {
    return '';
  }
  const shown = entry.usedBy.slice(0, MAX_USERS_SHOWN).map(userLabel).join(', ');
  const rest = entry.usedBy.length - MAX_USERS_SHOWN;
  return rest > 0 ? `${shown} and ${rest} more` : shown;
}

/**
 * The warning push, `walde deploy status`, and `walde deploy restore` print
 * when the site holds no value for required environment entries: one row per
 * entry with its kind and the tasks that need it, then the command that sets
 * one. `setHint` is what follows `walde env set <name>`, for example
 * ` --site-id <id>`. Nothing when every required entry has a value.
 *
 * ```text
 * 2 required entries have no value; the tasks that need them answer "Task misconfigured" until they are set:
 *   ECB_DATA_API_URL  variable  get-rates
 *   EODHD_API_TOKEN   secret    get-plan, get-rates
 * Set each with: walde env set <name>
 * ```
 */
export function renderUnconfiguredRequired(entries: readonly UnconfiguredRequiredEntry[], setHint = ''): string {
  if (entries.length === 0) {
    return '';
  }
  const noun = entries.length === 1 ? 'entry has' : 'entries have';
  const them = entries.length === 1 ? 'it answer' : 'them answer';
  const verb = entries.length === 1 ? 'it is' : 'they are';
  return [
    `${entries.length} required ${noun} no value; the tasks that need ${them} "Task misconfigured" until ${verb} set:`,
    ...rowsOf(entries),
    `Set each with: walde env set <name>${setHint}`,
  ].join('\n');
}

/**
 * The notice the push prints before its deploy is triggered when it declares
 * required entries the site does not declare yet: `walde env set` accepts a
 * name only once a deploy declares it, so such an entry has no value when
 * the deploy ends, unless an earlier deploy declared it and left a value that
 * a later push dropped (the platform keeps it dormant and restores it).
 * Nothing when there are none.
 *
 * ```text
 * This push declares 1 required entry the site does not declare yet; unless an earlier deploy left a value, the tasks that need it answer "Task misconfigured" from the end of this deploy until it is set:
 *   ECB_REFERENCE_RATES_URL  variable  get-rates
 * Set each once the deploy has declared it (while it runs or after it) with: walde env set <name>
 * ```
 */
export function renderNewRequired(entries: readonly UnconfiguredRequiredEntry[], setHint = ''): string {
  if (entries.length === 0) {
    return '';
  }
  const noun = entries.length === 1 ? 'entry' : 'entries';
  const them = entries.length === 1 ? 'it answer' : 'them answer';
  const verb = entries.length === 1 ? 'it is' : 'they are';
  return [
    `This push declares ${entries.length} required ${noun} the site does not declare yet; unless an earlier deploy left a value, the tasks that need ${them} "Task misconfigured" from the end of this deploy until ${verb} set:`,
    ...rowsOf(entries),
    `Set each once the deploy has declared it (while it runs or after it) with: walde env set <name>${setHint}`,
  ].join('\n');
}

/** One row per entry: its name, its kind and the tasks that need it, in aligned columns. */
function rowsOf(entries: readonly UnconfiguredRequiredEntry[]): string[] {
  const nameWidth = Math.max(...entries.map((entry) => entry.name.length));
  const kindWidth = Math.max(...entries.map((entry) => entry.kind.length));
  return entries.map((entry) => `  ${entry.name.padEnd(nameWidth)}  ${entry.kind.padEnd(kindWidth)}  ${usersOf(entry)}`.trimEnd());
}
