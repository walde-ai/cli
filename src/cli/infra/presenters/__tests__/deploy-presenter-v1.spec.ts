import { describe, expect, it, vi } from 'vitest';
import type { ProjectChange, ProjectChangesPage, StageDeployment, StageDeploymentsPage } from '@walde.ai/sdk';

import {
  DeployPresenterV1,
  formatDeployChanges,
  formatDeployDuration,
  formatDeployRestorePreview,
  formatDeployStageDeployments,
  formatDeployStatus,
  formatDeployStatusTime,
  formatDeployTableTime,
} from '@/cli/infra/presenters/deploy-presenter-v1';
import type { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';

/** The surfaces of `walde deploy` (spec issues/2026-12-17-deploy-history), line by line, in UTC. */

const UTC = { timeZone: 'UTC' };

function change(changeId: string, title: string, deployments: ProjectChange['deployments']): ProjectChange {
  return { changeId: changeId.padEnd(40, '0'), title, message: title, author: 'Alessandro Maggio', createdAt: '2026-12-01T00:00:00.000Z', deployments };
}

const done = (deployedAt: string, live = false) => ({ state: 'completed' as const, deploymentId: 'd', deployedAt, live });

const PAGE: ProjectChangesPage = {
  stages: ['staging', 'prod'],
  changes: [
    change('9f3c2a1', 'Add pricing page hero', { staging: done('2026-12-16T10:32:00Z', true) }),
    change('4b7e0d9', 'Fix footer links on mobile', { staging: done('2026-12-16T09:58:00Z') }),
    change('e12a8c4', 'Newsletter task: store subscribers', {
      staging: done('2026-12-15T18:10:00Z'),
      prod: { state: 'failed', deploymentId: 'd', requestedAt: '2026-12-15T18:20:00Z', reason: 'ui-build', message: 'npm ci' },
    }),
    change('77d1f05', 'Update brand colours', { staging: done('2026-12-15T17:41:00Z'), prod: done('2026-12-15T17:42:00Z', true) }),
    change('c0d4e77', 'Blog index paginates by 12', { staging: done('2026-12-14T11:03:00Z'), prod: done('2026-12-14T11:05:00Z') }),
    change('3a9b6e2', 'Initial template', { staging: done('2026-12-02T15:22:00Z'), prod: done('2026-12-02T15:24:00Z') }),
  ],
  total: 14,
  nextBefore: '3a9b6e2'.padEnd(40, '0'),
};

function deployment(changeId: string, title: string, extra: Partial<StageDeployment> & Pick<StageDeployment, 'state'>): StageDeployment {
  return {
    deploymentId: `01KC${changeId}`.padEnd(26, '0'),
    stageName: 'prod',
    siteId: 'site-1',
    changeId: changeId.padEnd(40, '0'),
    title,
    trigger: 'push',
    requestedAt: '2026-12-15T18:20:00Z',
    ...extra,
  } as StageDeployment;
}

describe('walde deploy list', () => {
  it('prints the change table with one column per stage, the legend and the paging line', () => {
    expect(formatDeployChanges('Bonanno Rappresentanze', PAGE, UTC)).toBe([
      'Project: Bonanno Rappresentanze',
      '',
      'COMMIT    MESSAGE                      STAGING          PROD',
      '9f3c2a1   Add pricing page hero        16 Dec 10:32 *   —',
      '4b7e0d9   Fix footer links on mobile   16 Dec 09:58     —',
      'e12a8c4   Newsletter task: store sub…  15 Dec 18:10     15 Dec 18:20 ✗',
      '77d1f05   Update brand colours         15 Dec 17:41     15 Dec 17:42 *',
      'c0d4e77   Blog index paginates by 12   14 Dec 11:03     14 Dec 11:05',
      '3a9b6e2   Initial template             2 Dec 15:22      2 Dec 15:24',
      '',
      '* what the environment shows now   ✗ failed',
      '6 of 14 commits. Older: walde deploy list --before 3a9b6e2',
    ].join('\n'));
  });

  it('leaves the paging line out on the last page and shows in progress cells', () => {
    const last = formatDeployChanges('P', {
      stages: ['staging', 'prod'],
      changes: [change('a61f9d0', 'Testimonials', { staging: { state: 'in-progress', deploymentId: 'd', requestedAt: '2026-12-17T11:30:12Z' } })],
      total: 1,
      nextBefore: null,
    }, UTC).split('\n');
    expect(last.at(-1)).toBe('* what the environment shows now   ✗ failed');
    expect(last[3]).toBe('a61f9d0   Testimonials                 in progress      —');
  });

  it('replaces the table when no change is recorded', () => {
    expect(formatDeployChanges('P', { stages: ['prod'], changes: [], total: 0, nextBefore: null }, UTC)).toBe(
      'Project: P\n\nNo changes recorded yet. The next push to main records them.',
    );
  });

  it('prints a stage\'s deployments with --target', () => {
    const page: StageDeploymentsPage = {
      deployments: [
        deployment('c0d4e77', 'Blog index paginates by 12', {
          state: 'completed', trigger: 'restore', requestedAt: '2026-12-17T11:20:00Z', finishedAt: '2026-12-17T11:21:04Z', ui: 'published', cloudDeployId: null,
        }),
        deployment('e12a8c4', 'Newsletter task: store subscribers', {
          state: 'failed', requestedAt: '2026-12-15T18:20:00Z', finishedAt: '2026-12-15T18:20:48Z', reason: 'ui-build', message: 'm', ui: 'not-published', cloudDeployId: null,
        }),
        deployment('77d1f05', 'Update brand colours', {
          state: 'completed', requestedAt: '2026-12-15T17:42:00Z', finishedAt: '2026-12-15T17:43:12Z', ui: 'published', cloudDeployId: null,
        }),
      ],
      nextBefore: null,
    };
    const liveId = page.deployments[0]!.deploymentId;
    expect(formatDeployStageDeployments('Bonanno Rappresentanze', 'prod', page, liveId, UTC)).toBe([
      'Project: Bonanno Rappresentanze · prod',
      '',
      'COMMIT    MESSAGE                      STATE         REQUESTED      DURATION    TRIGGER',
      'c0d4e77   Blog index paginates by 12   completed *   17 Dec 11:20   1 min 4 s   restore',
      'e12a8c4   Newsletter task: store sub…  failed ✗      15 Dec 18:20   48 s        push',
      '77d1f05   Update brand colours         completed     15 Dec 17:42   1 min 12 s  push',
      '',
      '* what the environment shows now   ✗ failed: walde deploy status <commit> --target prod',
      '3 deployments.',
    ].join('\n'));
    const paged = formatDeployStageDeployments('P', 'prod', { deployments: page.deployments, nextBefore: '01KCJ8Z4Q7M2V5X9R3T6W8Y1B4' }, null, UTC);
    expect(paged.split('\n').at(-1)).toBe('3 deployments. Older: walde deploy list --target prod --before 01KCJ8Z4Q7M2V5X9R3T6W8Y1B4');
  });
});

describe('walde deploy restore', () => {
  const target = { changeId: 'c0d4e77'.padEnd(40, '0'), title: 'Blog index paginates by 12' };

  it('prints what the stage serves, what it will serve, the count and the branch line', () => {
    expect(formatDeployRestorePreview({
      stageName: 'prod', live: { changeId: '77d1f05'.padEnd(40, '0'), title: 'Update brand colours' }, target, leaving: 1,
    })).toBe([
      'prod serves   77d1f05 Update brand colours',
      'It will serve c0d4e77 Blog index paginates by 12',
      '1 commit leaves prod. Store data and environment values stay as they are.',
      'Branch prod does not move: the next push to main resets it and deploys it again.',
    ].join('\n'));
  });

  it('counts in the plural, past five pages, and leaves the line out when told to', () => {
    const base = { stageName: 'staging', live: null, target };
    expect(formatDeployRestorePreview({ ...base, leaving: 3 }).split('\n')[2]).toBe('3 commits leave staging. Store data and environment values stay as they are.');
    expect(formatDeployRestorePreview({ ...base, leaving: 'more-than-250' }).split('\n')[2]).toBe('More than 250 commits leave staging. Store data and environment values stay as they are.');
    expect(formatDeployRestorePreview({ ...base, leaving: null })).toBe([
      'staging serves nothing recorded yet',
      'It will serve  c0d4e77 Blog index paginates by 12',
      'Branch staging does not move: the next push to main resets it and deploys it again.',
    ].join('\n'));
  });

  it('prints the outcome after the Deploying line and sets exit code 1 when it did not go live', async () => {
    const out: string[] = [];
    const prompt = { text: vi.fn(async () => 'prod') } as unknown as IPromptComponent;
    const presenter = new DeployPresenterV1(prompt, (text) => { out.push(text); });
    expect(await presenter.askStageName()).toBe('prod');
    expect(prompt.text).toHaveBeenCalledWith('Type the environment name to confirm', { skipFlag: '--yes' });

    presenter.presentDeploying(target.changeId, 'prod');
    presenter.presentDeployCompleted(deployment('c0d4e77', 't', {
      state: 'completed', requestedAt: '2026-12-17T11:20:02Z', finishedAt: '2026-12-17T11:21:06Z', ui: 'published', cloudDeployId: null,
    }) as never);
    const failed = deployment('c0d4e77', 't', {
      state: 'failed', requestedAt: '2026-12-17T11:20:00Z', finishedAt: '2026-12-17T11:20:48Z', reason: 'ui-build',
      message: 'npm ci exited with code 1: npm ERR! code ERESOLVE', ui: 'not-published', cloudDeployId: null,
    });
    presenter.presentDeploying(target.changeId, 'prod');
    presenter.presentDeployFailed('prod', '01KCMR4T2V8X6Z0B3D5F7H9K1M', failed as never, 'ignored');
    presenter.presentDeploying(target.changeId, 'prod');
    presenter.presentDeployRefused('deploy/busy: prod has a deployment in progress (01KCMQ9A1B2C3D4E5F6G7H8J9K); wait for it to end');
    const plain = out.join('').replace(/\u001b\[[0-9;]*m/g, '');
    expect(plain).toBe([
      'Deploying c0d4e77 to prod… completed in 1 min 4 s',
      'Deploying c0d4e77 to prod… failed after 48 s',
      '  ui-build: npm ci exited with code 1: npm ERR! code ERESOLVE',
      '  Read it again with: walde deploy status 01KCMR4T2V8X6Z0B3D5F7H9K1M --target prod',
      'Deploying c0d4e77 to prod… refused',
      '  deploy/busy: prod has a deployment in progress (01KCMQ9A1B2C3D4E5F6G7H8J9K); wait for it to end',
      '',
    ].join('\n'));
    expect(process.exitCode).toBe(1);
    process.exitCode = 0;
  });

  it('follows completed with the required entries without a value, indented, and keeps exit code 0 (#1942)', () => {
    const out: string[] = [];
    const presenter = new DeployPresenterV1({ text: vi.fn() } as unknown as IPromptComponent, (text) => { out.push(text); });
    presenter.presentDeploying(target.changeId, 'prod');
    presenter.presentDeployCompleted(deployment('c0d4e77', 't', {
      state: 'completed', requestedAt: '2026-12-17T11:20:02Z', finishedAt: '2026-12-17T11:21:06Z', ui: 'published', cloudDeployId: 'x',
    }) as never, [{ name: 'EODHD_API_TOKEN', kind: 'secret', usedBy: ['get-plan'] }]);
    expect(out.join('').replace(/\u001b\[[0-9;]*m/g, '')).toBe([
      'Deploying c0d4e77 to prod… completed in 1 min 4 s',
      '  1 required entry has no value; the tasks that need it answer "Task misconfigured" until it is set:',
      '    EODHD_API_TOKEN  secret  get-plan',
      '  Set each with: walde env set <name> --site-id site-1',
      '',
    ].join('\n'));
    expect(process.exitCode ?? 0).toBe(0);
  });
});

describe('walde deploy status', () => {
  it('prints a completed, a failed and an in-progress deployment', () => {
    const completed = deployment('c0d4e77', 'Blog index paginates by 12', {
      state: 'completed', trigger: 'restore', requestedAt: '2026-12-17T11:20:02Z', finishedAt: '2026-12-17T11:21:06Z', ui: 'published', cloudDeployId: 'x',
    });
    const failed = deployment('e12a8c4', 'Newsletter task: store subscribers', {
      state: 'failed', requestedAt: '2026-12-15T18:20:02Z', finishedAt: '2026-12-15T18:21:50Z', reason: 'ui-build',
      message: 'npm ci exited with code 1: npm ERR! code ERESOLVE', ui: 'not-published', cloudDeployId: null,
    });
    const running = deployment('a61f9d0', 'Testimonials section on the home page', { state: 'in-progress', requestedAt: '2026-12-17T11:30:12Z' });
    expect(formatDeployStatus([{ heading: null, deployment: completed, cloudCode: '4 tasks deployed' }], UTC)).toBe([
      'Commit       c0d4e77 Blog index paginates by 12',
      'Deployed     17 Dec 2026, 11:21 · 1 min 4 s · restore',
      'UI           published',
      'Cloud code   4 tasks deployed',
    ].join('\n'));
    expect(formatDeployStatus([{ heading: null, deployment: failed, cloudCode: null }], UTC)).toBe([
      'Commit       e12a8c4 Newsletter task: store subscribers',
      'Failed       15 Dec 2026, 18:21 · 1 min 48 s · push',
      'Reason       ui-build: npm ci exited with code 1: npm ERR! code ERESOLVE',
    ].join('\n'));
    expect(formatDeployStatus([{ heading: null, deployment: running, cloudCode: null }], UTC)).toBe([
      'Commit       a61f9d0 Testimonials section on the home page',
      'In progress  since 17 Dec 2026, 11:30 · push',
    ].join('\n'));
  });

  // #1942: the stage served tasks that could not run, and the status said nothing.
  it('adds a Config warning under Cloud code that lists the required entries without a value and the tasks that need them', () => {
    const completed = deployment('c0d4e77', 'Blog index paginates by 12', {
      state: 'completed', trigger: 'push', requestedAt: '2026-12-17T11:20:02Z', finishedAt: '2026-12-17T11:21:06Z', ui: 'published', cloudDeployId: 'x',
    });
    expect(formatDeployStatus([{
      heading: null, deployment: completed, cloudCode: '62 tasks deployed',
      unconfiguredRequired: [
        { name: 'ECB_DATA_API_URL', kind: 'variable', usedBy: ['get-rates'] },
        { name: 'EODHD_API_TOKEN', kind: 'secret', usedBy: ['get-plan', 'get-rates'] },
      ],
    }], UTC)).toBe([
      'Commit       c0d4e77 Blog index paginates by 12',
      'Deployed     17 Dec 2026, 11:21 · 1 min 4 s · push',
      'UI           published',
      'Cloud code   62 tasks deployed',
      'Config       2 required entries have no value; the tasks that need them answer "Task misconfigured" until they are set:',
      `               ECB_DATA_API_URL  variable  get-rates`,
      `               EODHD_API_TOKEN   secret    get-plan, get-rates`,
      `             Set each with: walde env set <name> --site-id ${completed.siteId}`,
    ].join('\n'));
  });

  it('opens each stage block with its name without --target, and reads Nothing recorded yet', () => {
    const notPublished = deployment('c0d4e77', 't', {
      state: 'completed', requestedAt: '2026-12-17T11:20:02Z', finishedAt: '2026-12-17T11:21:06Z', ui: 'not-published', cloudDeployId: null,
    });
    expect(formatDeployStatus([
      { heading: 'staging', deployment: null, cloudCode: null },
      { heading: 'prod', deployment: notPublished, cloudCode: null },
    ], UTC)).toBe([
      'staging',
      'Nothing recorded yet',
      '',
      'prod',
      'Commit       c0d4e77 t',
      'Deployed     17 Dec 2026, 11:21 · 1 min 4 s · push',
      'UI           not published',
      'Cloud code   none',
    ].join('\n'));
  });
});

describe('times', () => {
  it('formats table and status times, and durations', () => {
    expect(formatDeployTableTime('2026-12-16T10:32:41Z', 'UTC')).toBe('16 Dec 10:32');
    expect(formatDeployTableTime('2026-12-16T10:32:41Z', 'Europe/Rome')).toBe('16 Dec 11:32');
    expect(formatDeployStatusTime('2026-12-17T11:21:06Z', 'UTC')).toBe('17 Dec 2026, 11:21');
    expect(formatDeployDuration('2026-12-17T11:20:02Z', '2026-12-17T11:20:50Z')).toBe('48 s');
    expect(formatDeployDuration('2026-12-17T11:20:02Z', '2026-12-17T11:22:07Z')).toBe('2 min 5 s');
  });
});
