import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { StartedExecution } from '@walde.ai/sdk';

import { WorkflowPresenterV1 } from '../workflow-presenter-v1';

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g;

const STARTED = { executionId: '01KD5T7Q2N5K7J9M1P3R5T7V9X', repeated: false, case: { id: '01KD5T7Q2M8Z4V6N3X9R1C0WBH', reference: 1042 } } as unknown as StartedExecution;

describe('WorkflowPresenterV1', () => {
  const presenter = new WorkflowPresenterV1();
  let out: string[];
  let errors: string[];

  beforeEach(() => {
    out = [];
    errors = [];
    process.exitCode = undefined;
    vi.spyOn(console, 'log').mockImplementation((text: string) => void out.push(text.replace(ANSI, '')));
    vi.spyOn(console, 'error').mockImplementation((text: string) => void errors.push(text.replace(ANSI, '')));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it.each([
    [false, '✓ Started handle-customer-request'],
    [true, '✓ Already started handle-customer-request'],
  ])('prints the run and its case (repeated: %s)', (repeated, headline) => {
    presenter.presentStarted({ workflow: 'handle-customer-request', started: { ...STARTED, repeated }, json: false });

    expect(out.join('\n').split('\n')).toEqual([headline, '  Case: #1042 (01KD5T7Q2M8Z4V6N3X9R1C0WBH)', '  Run:  01KD5T7Q2N5K7J9M1P3R5T7V9X']);
    expect(process.exitCode).toBeUndefined();
  });

  it('prints the answer alone with --json', () => {
    presenter.presentStarted({ workflow: 'handle-customer-request', started: STARTED, json: true });

    expect(JSON.parse(out.join('\n'))).toEqual(STARTED);
    expect(errors).toEqual([]);
  });

  it('prints a refusal as an error and exits with 1', () => {
    presenter.presentError('This site has no workflow "triage".');

    expect(errors).toEqual(['✗ This site has no workflow "triage".']);
    expect(out).toEqual([]);
    expect(process.exitCode).toBe(1);
  });
});
