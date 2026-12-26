import { readFileSync } from 'fs';

import { UserError } from '@/cli/domain/exceptions';

/** The two ways to hand over the state of a run, for every command that starts one. */
export interface StartStateOptions {
  /** The state as JSON. */
  state?: string;
  /** A file that holds the state as JSON. */
  stateFile?: string;
}

/** The state that a run begins with, `{}` when the options name none. Whether it fits the workflow, the platform says. */
export function readStartState({ state, stateFile }: StartStateOptions): Record<string, unknown> {
  if (state !== undefined && stateFile !== undefined) {
    throw new UserError('Pass the state with --state or with --state-file, not with both.');
  }
  if (stateFile !== undefined) {
    return parseState(readStateFile(stateFile), `The file '${stateFile}'`);
  }
  return state === undefined ? {} : parseState(state, '--state');
}

function readStateFile(path: string): string {
  try {
    return readFileSync(path, 'utf-8');
  } catch (error) {
    throw new UserError(`Could not read the state file '${path}': ${error instanceof Error ? error.message : String(error)}`);
  }
}

function parseState(text: string, source: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new UserError(`${source} does not hold valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new UserError(`${source} must hold a JSON object.`);
  }
  return parsed as Record<string, unknown>;
}
