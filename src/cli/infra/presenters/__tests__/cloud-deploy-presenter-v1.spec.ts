import { describe, expect, it } from 'vitest';
import { EMPTY_CLOUD_DEPLOY_CHANGES } from '@walde.ai/sdk';
import type { CloudDeploySummary } from '@walde.ai/sdk';

import {
  CLOUD_DEPLOY_OUTCOME_WINDOW_MS,
  cloudDeployStateLabel,
  formatCloudDeployDuration,
  formatCloudDeployList,
  formatCloudDeployStatus,
  formatCloudDeployWhen,
} from '@/cli/infra/presenters/cloud-deploy-presenter-v1';

const SITE = 'Bonanno Rappresentanze (prod)';
const NOW = new Date('2026-12-16T10:05:00.000Z');
const REFUSAL_MESSAGE = '[store/protected-removal] Store "notes" has termination protection enabled and cannot be removed by a push. To delete the store, first set terminationProtection to WaldeStore.TERMINATION_PROTECTION_DISABLED and push, then remove the store and push again.';

const IN_PROGRESS: CloudDeploySummary = {
  deployId: '4ewrx3mq8jyzfllaexuaw-deploy-1797374699113',
  state: 'pending',
  requestedAt: '2026-12-16T10:04:03.900Z',
};
const COMPLETED: CloudDeploySummary = {
  deployId: '4ewrx3mq8jyzfllaexuaw-deploy-1797374640113',
  state: 'completed',
  requestedAt: '2026-12-16T09:58:03.118Z',
  finishedAt: '2026-12-16T09:58:21.540Z',
  changes: { ...EMPTY_CLOUD_DEPLOY_CHANGES, tasksDeployed: 4, storesCreated: 1, fileStoresCreated: 2, feedsCreated: 2, feedsDeleted: 1, userPoolsUpdated: 1, authorizersUpdated: 1 },
};
const REFUSED: CloudDeploySummary = {
  deployId: '4ewrx3mq8jyzfllaexuaw-deploy-1797374461832',
  state: 'refused',
  requestedAt: '2026-12-16T09:41:03.412Z',
  finishedAt: '2026-12-16T09:41:06.020Z',
  stage: 'plan',
  reason: 'store/protected-removal',
  message: REFUSAL_MESSAGE,
  storeName: 'notes',
};
const FAILED: CloudDeploySummary = {
  deployId: '4ewrx3mq8jyzfllaexuaw-deploy-1797374032110',
  state: 'failed',
  requestedAt: '2026-12-16T09:12:03.000Z',
  finishedAt: '2026-12-16T09:12:44.000Z',
  stage: 'functions',
  message: 'The role defined for the function cannot be assumed by Lambda.',
};
const NO_OUTCOME: CloudDeploySummary = {
  deployId: '4ewrx3mq8jyzfllaexuaw-deploy-1797369040113',
  state: 'pending',
  requestedAt: '2026-12-16T08:30:03.000Z',
};

describe('formatCloudDeployList', () => {
  it('prints one block of three lines per deploy, every state of Surfaces', () => {
    expect(formatCloudDeployList(SITE, [IN_PROGRESS, COMPLETED, REFUSED, FAILED, NO_OUTCOME], { now: NOW })).toBe([
      'Site: Bonanno Rappresentanze (prod)',
      '',
      '4ewrx3mq8jyzfllaexuaw-deploy-1797374699113',
      '  In progress           2026-12-16 10:04:03 UTC',
      '  Applying the cloud code of this push...',
      '',
      '4ewrx3mq8jyzfllaexuaw-deploy-1797374640113',
      '  Completed             2026-12-16 09:58:03 UTC   18 s',
      '  4 tasks deployed · 1 store created · 2 file stores created · 2 feeds created · 1 feed deleted · 1 user pool updated',
      '',
      '4ewrx3mq8jyzfllaexuaw-deploy-1797374461832',
      '  Refused               2026-12-16 09:41:03 UTC   3 s',
      `  ${REFUSAL_MESSAGE}`,
      '',
      '4ewrx3mq8jyzfllaexuaw-deploy-1797374032110',
      '  Failed                2026-12-16 09:12:03 UTC   41 s',
      '  Failed during functions: The role defined for the function cannot be assumed by Lambda.',
      '',
      '4ewrx3mq8jyzfllaexuaw-deploy-1797369040113',
      '  No outcome recorded   2026-12-16 08:30:03 UTC',
      '  The platform recorded no outcome for this deploy. Push again to be sure.',
    ].join('\n'));
  });

  it('prints the empty list', () => {
    expect(formatCloudDeployList(SITE, [], { now: NOW })).toBe('Site: Bonanno Rappresentanze (prod)\n\nNo cloud code deploys yet.');
  });

  it('paints the state word by its meaning', () => {
    const paint = { accent: (t: string) => `<a>${t}</a>`, error: (t: string) => `<e>${t}</e>`, soft: (t: string) => `<s>${t}</s>` };
    const output = formatCloudDeployList(SITE, [IN_PROGRESS, COMPLETED, REFUSED, FAILED, NO_OUTCOME], { now: NOW, paint });
    expect(output).toContain('<s>In progress</s>');
    expect(output).toContain('<a>Completed</a>');
    expect(output).toContain('<e>Refused</e>');
    expect(output).toContain('<e>Failed</e>');
    expect(output).toContain('<e>No outcome recorded</e>');
  });
});

describe('formatCloudDeployStatus', () => {
  it('prints a refusal with its reason, store and message', () => {
    expect(formatCloudDeployStatus(SITE, REFUSED, { now: NOW })).toBe([
      'Site: Bonanno Rappresentanze (prod)',
      '',
      'Deploy     4ewrx3mq8jyzfllaexuaw-deploy-1797374461832',
      'State      Refused',
      'Requested  2026-12-16 09:41:03 UTC',
      'Finished   2026-12-16 09:41:06 UTC',
      'Reason     store/protected-removal (store: notes)',
      '',
      REFUSAL_MESSAGE,
    ].join('\n'));
  });

  it('names a refused user pool', () => {
    const refused = { ...REFUSED, reason: 'user-pool/protected-removal', storeName: undefined, userPoolName: 'scratch' };
    expect(formatCloudDeployStatus(SITE, refused, { now: NOW })).toContain('Reason     user-pool/protected-removal (user pool: scratch)');
  });

  it('prints a completed deploy with its changes', () => {
    expect(formatCloudDeployStatus(SITE, COMPLETED, { now: NOW })).toBe([
      'Site: Bonanno Rappresentanze (prod)',
      '',
      'Deploy     4ewrx3mq8jyzfllaexuaw-deploy-1797374640113',
      'State      Completed',
      'Requested  2026-12-16 09:58:03 UTC',
      'Finished   2026-12-16 09:58:21 UTC',
      'Changes    4 tasks deployed · 1 store created · 2 file stores created · 2 feeds created · 1 feed deleted · 1 user pool updated',
    ].join('\n'));
  });

  it('prints a deploy in progress with the command that reads it again', () => {
    expect(formatCloudDeployStatus(SITE, IN_PROGRESS, { now: NOW })).toBe([
      'Site: Bonanno Rappresentanze (prod)',
      '',
      'Deploy     4ewrx3mq8jyzfllaexuaw-deploy-1797374699113',
      'State      In progress',
      'Requested  2026-12-16 10:04:03 UTC',
      '',
      'The platform is applying this deploy. Read it again in a moment: walde cloud deploy status 4ewrx3mq8jyzfllaexuaw-deploy-1797374699113',
    ].join('\n'));
  });

  it('prints a failure with its stage and message', () => {
    expect(formatCloudDeployStatus(SITE, FAILED, { now: NOW })).toBe([
      'Site: Bonanno Rappresentanze (prod)',
      '',
      'Deploy     4ewrx3mq8jyzfllaexuaw-deploy-1797374032110',
      'State      Failed',
      'Requested  2026-12-16 09:12:03 UTC',
      'Finished   2026-12-16 09:12:44 UTC',
      'Stage      functions',
      '',
      'The role defined for the function cannot be assumed by Lambda.',
    ].join('\n'));
  });

  it('prints a deploy with no outcome after twenty-five minutes', () => {
    expect(formatCloudDeployStatus(SITE, NO_OUTCOME, { now: NOW })).toBe([
      'Site: Bonanno Rappresentanze (prod)',
      '',
      'Deploy     4ewrx3mq8jyzfllaexuaw-deploy-1797369040113',
      'State      No outcome recorded',
      'Requested  2026-12-16 08:30:03 UTC',
      '',
      'The platform recorded no outcome for this deploy. Push again to be sure.',
    ].join('\n'));
  });
});

describe('the state word, the time and the duration', () => {
  it('reads a pending deploy In progress until twenty-five minutes after its request', () => {
    const requestedAt = '2026-12-16T10:00:00.000Z';
    const at = (ms: number) => new Date(Date.parse(requestedAt) + ms);
    expect(CLOUD_DEPLOY_OUTCOME_WINDOW_MS).toBe(1_500_000);
    expect(cloudDeployStateLabel({ deployId: 'd', state: 'pending', requestedAt }, at(1_499_999))).toBe('In progress');
    expect(cloudDeployStateLabel({ deployId: 'd', state: 'pending', requestedAt }, at(1_500_000))).toBe('No outcome recorded');
    expect(cloudDeployStateLabel({ deployId: 'd', state: 'completed', requestedAt }, at(0))).toBe('Completed');
    expect(cloudDeployStateLabel({ deployId: 'd', state: 'refused', requestedAt }, at(0))).toBe('Refused');
    expect(cloudDeployStateLabel({ deployId: 'd', state: 'failed', requestedAt }, at(0))).toBe('Failed');
  });

  it('formats the time in UTC', () => {
    expect(formatCloudDeployWhen('2026-12-16T09:41:03.412Z')).toBe('2026-12-16 09:41:03 UTC');
  });

  it('formats the duration under and from a minute, and none without an outcome', () => {
    expect(formatCloudDeployDuration(COMPLETED)).toBe('18 s');
    expect(formatCloudDeployDuration({ ...COMPLETED, finishedAt: '2026-12-16T10:00:08.118Z' })).toBe('2 min 5 s');
    expect(formatCloudDeployDuration({ ...COMPLETED, finishedAt: '2026-12-16T09:59:03.118Z' })).toBe('1 min 0 s');
    expect(formatCloudDeployDuration(IN_PROGRESS)).toBeUndefined();
  });
});
