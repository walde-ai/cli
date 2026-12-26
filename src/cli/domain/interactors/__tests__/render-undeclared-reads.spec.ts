import { describe, expect, it } from 'vitest';

import type { UndeclaredEnvironmentRead } from '@walde.ai/sdk';
import { renderUndeclaredReads } from '../render-undeclared-reads';

const read = (taskName: string, kind: 'secret' | 'variable', name: string, filePath: string, line: number, sharedRuntime = false, runByWorkflow = false, runsAsJob = false): UndeclaredEnvironmentRead =>
  ({ taskName, kind, name, computed: name === '', filePath, line, sharedRuntime, runByWorkflow, runsAsJob });

describe('renderUndeclaredReads', () => {
  it('prints the reads in aligned columns, a computed name in words, and the tasks that keep the whole site', () => {
    expect(renderUndeclaredReads([
      read('get-plan', 'secret', 'EODHD_API_TOKEN', 'dev/cloud/src/lib/rates.ts', 14),
      read('get-rates', 'variable', 'ECB_DATA_API_URL', 'dev/cloud/src/apis/get-rates.ts', 31),
      read('sync-rates', 'secret', '', 'dev/cloud/src/lib/config.ts', 8),
    ])).toBe([
      '3 reads of configuration that the reading task does not declare:',
      '    get-plan    secret    EODHD_API_TOKEN   dev/cloud/src/lib/rates.ts:14',
      '    get-rates   variable  ECB_DATA_API_URL  dev/cloud/src/apis/get-rates.ts:31',
      '    sync-rates  secret    (computed name)   dev/cloud/src/lib/config.ts:8',
      "  Declare each entry in the task's environment member and read it with this.env.<NAME>.",
      '  Until you do, these tasks keep receiving every variable and secret of the site: get-plan, get-rates, sync-rates.',
      '  A later Walde release stops that, and these reads will then find no value.',
    ].join('\n'));
  });

  it('counts one read in the singular', () => {
    expect(renderUndeclaredReads([read('a', 'secret', 'X_Y', 'a.ts', 1)]).split('\n')[0])
      .toBe('1 read of configuration that the reading task does not declare:');
  });

  it('prints twenty rows, counts the rest and names every task', () => {
    const lines = renderUndeclaredReads(
      Array.from({ length: 23 }, (_, index) => read(`task-${String(index).padStart(2, '0')}`, 'secret', 'TOKEN', 'a.ts', index + 1)),
    ).split('\n');

    expect(lines).toHaveLength(1 + 20 + 1 + 3);
    expect(lines[21]).toBe('    and 3 more');
    expect(lines[23]).toContain('task-00, ');
    expect(lines[23]).toContain(', task-22.');
  });

  it('ends the reads of tasks in a shared Lambda in a block of their own', () => {
    expect(renderUndeclaredReads([
      read('get-order', 'secret', 'ERP_TOKEN', 'a.ts', 1, true),
      read('sync', 'secret', 'ERP_TOKEN', 'a.ts', 1),
    ])).toBe([
      '1 read of configuration that the reading task does not declare:',
      '    sync  secret  ERP_TOKEN  a.ts:1',
      "  Declare each entry in the task's environment member and read it with this.env.<NAME>.",
      '  Until you do, these tasks keep receiving every variable and secret of the site: sync.',
      '  A later Walde release stops that, and these reads will then find no value.',
      '1 read of configuration that a task in a shared Lambda does not declare:',
      '    get-order  secret  ERP_TOKEN  a.ts:1',
      "  Declare each entry in the task's environment member and read it with this.env.<NAME>.",
      '  These reads find no value once this push is deployed, unless another task of the same Lambda declares the entry.',
    ].join('\n'));
  });

  it('says that a workflow gives its steps only what their task declares, and names those tasks', () => {
    expect(renderUndeclaredReads([
      read('classify', 'secret', 'ERP_TOKEN', 'a.ts', 1, false, true),
      read('sync', 'secret', 'ERP_TOKEN', 'a.ts', 1),
      read('get-order', 'secret', 'ERP_TOKEN', 'a.ts', 1, true, true),
    ]).split('\n').slice(3, 8)).toEqual([
      "  Declare each entry in the task's environment member and read it with this.env.<NAME>.",
      '  Until you do, these tasks keep receiving every variable and secret of the site: classify, sync.',
      '  A later Walde release stops that, and these reads will then find no value.',
      '  As a step of a workflow, these tasks receive only what they declare, so their reads find no value there once this push is deployed: classify.',
      '1 read of configuration that a task in a shared Lambda does not declare:',
    ]);
  });

  it('says that a job receives only what it declares, and never that it keeps the whole site', () => {
    expect(renderUndeclaredReads([
      read('nightly', 'secret', 'ERP_TOKEN', 'a.ts', 1, false, true, true),
      read('sync', 'secret', 'ERP_TOKEN', 'a.ts', 1),
    ])).toBe([
      '1 read of configuration that the reading task does not declare:',
      '    sync  secret  ERP_TOKEN  a.ts:1',
      "  Declare each entry in the task's environment member and read it with this.env.<NAME>.",
      '  Until you do, these tasks keep receiving every variable and secret of the site: sync.',
      '  A later Walde release stops that, and these reads will then find no value.',
      '1 read of configuration that the reading job does not declare:',
      '    nightly  secret  ERP_TOKEN  a.ts:1',
      "  Declare each entry in the task's environment member and read it with this.env.<NAME>.",
      '  The container of a job receives only what the job declares, whatever starts it, so these reads find no value once this push is deployed.',
    ].join('\n'));
  });

  it('prints nothing without a finding', () => {
    expect(renderUndeclaredReads([])).toBe('');
  });
});
