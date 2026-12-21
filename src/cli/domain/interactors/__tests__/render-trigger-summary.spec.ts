import { describe, expect, it } from 'vitest';

import { renderTriggerSummary } from '../render-trigger-summary';

describe('renderTriggerSummary', () => {
  it('renders the rows of the spec, columns aligned on their widest member', () => {
    expect(renderTriggerSummary([
      { taskName: 'daily-lead-digest', triggerId: 'nightly', kind: 'schedule', description: 'every day at 08:00 Europe/Rome' },
      { taskName: 'sync-crm', triggerId: 'poll', kind: 'schedule', description: 'every 15 minutes' },
    ])).toBe(
      'Triggers (2):\n  daily-lead-digest  nightly  schedule  every day at 08:00 Europe/Rome\n  sync-crm           poll     schedule  every 15 minutes',
    );
  });

  it('renders the event rows after the schedule rows of their task, with the event name as the description, as the Surfaces show', () => {
    expect(renderTriggerSummary([
      { taskName: 'daily-lead-digest', triggerId: 'nightly', kind: 'schedule', description: 'every day at 08:00 Europe/Rome' },
      { taskName: 'sync-crm', triggerId: 'poll', kind: 'schedule', description: 'every 15 minutes' },
      { taskName: 'sync-crm', triggerId: 'on-lead', kind: 'event', description: 'lead.created' },
    ])).toBe(
      'Triggers (3):\n  daily-lead-digest  nightly  schedule  every day at 08:00 Europe/Rome\n  sync-crm           poll     schedule  every 15 minutes\n  sync-crm           on-lead  event     lead.created',
    );
  });

  it('renders nothing when the project declares no trigger', () => {
    expect(renderTriggerSummary([])).toBe('');
  });

  it('aligns a single row on itself', () => {
    expect(renderTriggerSummary([{ taskName: 'digest', triggerId: 'nightly', kind: 'schedule', description: 'every day at 08:00 UTC' }]))
      .toBe('Triggers (1):\n  digest  nightly  schedule  every day at 08:00 UTC');
  });
});
