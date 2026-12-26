import { describe, expect, it } from 'vitest';

import type { CloudContainerPoolGroup } from '@walde.ai/sdk';
import { renderContainerPools } from '../render-container-pools';

const group = (tasks: string[], members: Partial<CloudContainerPoolGroup> = {}): CloudContainerPoolGroup => ({
  pool: 'shared', size: 'm1.medium', tasks, permissions: ['store messages: read'], secrets: [],
  runsPerContainer: 20, memoryPerRunMb: 204, maxContainers: 5, minWarm: 0, ...members,
});

describe('renderContainerPools', () => {
  it('prints one aligned row per group', () => {
    expect(renderContainerPools([group(['draft-reply', 'sort-message']), group(['sync-crm'], { secrets: ['CRM_TOKEN'] })])).toBe([
      'Container pools (2):',
      '  shared  m1.medium  draft-reply, sort-message  20 runs of 204 MB, up to 5 containers  store messages: read',
      '  shared  m1.medium  sync-crm                   20 runs of 204 MB, up to 5 containers  store messages: read; secret CRM_TOKEN',
    ].join('\n'));
  });

  it('counts one run and one container, and prints nothing without a pool', () => {
    expect(renderContainerPools([group(['one'], { permissions: [], runsPerContainer: 1, memoryPerRunMb: 4096, maxContainers: 1 })]))
      .toBe('Container pools (1):\n  shared  m1.medium  one  1 run of 4096 MB, up to 1 container  no permissions or secrets');
    expect(renderContainerPools([])).toBe('');
  });
});
