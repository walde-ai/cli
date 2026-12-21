import * as http from 'http';
import * as net from 'net';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { TriggerRunDocument } from '@walde.ai/sdk';

import { CommandTaskRun } from '@/cli/domain/interactors/command-task-run';
import { UserError } from '@/cli/domain/exceptions';
import { TriggerRunPresenterJson } from '@/cli/infra/presenters/trigger-run-presenter-json';
import { TriggerRunPresenterV1 } from '@/cli/infra/presenters/trigger-run-presenter-v1';
import type { ITriggerRunPresenter } from '@/cli/domain/ports/presenters/i-trigger-run-presenter';

/**
 * `walde task run` (spec `issues/2026-12-15-scheduled-event-triggers`, part 2):
 * one trigger delivered to a dev server over the trigger route, the outcome
 * printed and turned into the exit code. The dev server here is a stand-in
 * that answers the route's documents; the real one is covered by the SDK's
 * own suite and the integration suite.
 */
async function freePort(): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const probe = net.createServer();
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      if (address === null || typeof address === 'string') {
        probe.close();
        reject(new Error('no port'));
        return;
      }
      probe.close(() => resolve(address.port));
    });
  });
}

describe('CommandTaskRun', () => {
  let server: http.Server | null = null;
  let port: number;
  const requests: { url: string; body: string }[] = [];
  let answer: { status: number; body: string } = { status: 200, body: '{}' };
  const lines: string[] = [];
  const errors: string[] = [];
  const exitCodes: number | string | undefined[] = [];

  beforeEach(async () => {
    requests.length = 0;
    lines.length = 0;
    errors.length = 0;
    exitCodes.length = 0;
    process.exitCode = undefined;
    vi.spyOn(console, 'log').mockImplementation((line: string) => {
      lines.push(String(line));
    });
    vi.spyOn(console, 'error').mockImplementation((line: string) => {
      errors.push(String(line));
    });
    port = await freePort();
    server = http.createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        requests.push({ url: request.url ?? '', body: Buffer.concat(chunks).toString('utf8') });
        response.statusCode = answer.status;
        response.setHeader('Content-Type', 'application/json');
        response.end(answer.body);
      });
    });
    await new Promise<void>((resolve) => server!.listen(port, '127.0.0.1', () => resolve()));
  });

  afterEach(async () => {
    if (server !== null) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
    process.exitCode = undefined;
    vi.restoreAllMocks();
  });

  function recordingPresenter(): ITriggerRunPresenter & { runs: TriggerRunDocument[]; unknown: string[]; notRunning: string[] } {
    return {
      runs: [],
      unknown: [],
      notRunning: [],
      presentRun(document) {
        this.runs.push(document);
      },
      presentUnknownTrigger(message) {
        this.unknown.push(message);
      },
      presentDevNotRunning(message) {
        this.notRunning.push(message);
      },
    };
  }

  it('delivers the trigger to the route without a body, and hands the outcome document to the presenter', async () => {
    const document: TriggerRunDocument = { task: 'nightly-digest', triggerId: 'schedule', outcome: { kind: 'succeeded', durationMs: 12 } };
    answer = { status: 200, body: JSON.stringify(document) };
    const presenter = recordingPresenter();

    await new CommandTaskRun(presenter).execute({ taskName: 'nightly-digest', triggerId: 'schedule', port });

    expect(requests).toEqual([{ url: '/_walde/dev/triggers/nightly-digest/schedule', body: '' }]);
    expect(presenter.runs).toEqual([document]);
  });

  it('delivers --data as the JSON body in place of the schedule\'s static input', async () => {
    answer = { status: 200, body: JSON.stringify({ task: 'data-retention', triggerId: 'purge', outcome: { kind: 'rejected', reason: 'invalid-input', message: 'Invalid input', issues: [] }, deadLetter: 'dev/cloud/.walde/dead-letters/data-retention/purge.jsonl' }) };
    const presenter = recordingPresenter();

    await new CommandTaskRun(presenter).execute({ taskName: 'data-retention', triggerId: 'purge', data: '{"olderThanDays":"30"}', port });

    expect(JSON.parse(requests[0].body)).toEqual({ olderThanDays: '30' });
    expect(presenter.runs[0].deadLetter).toBe('dev/cloud/.walde/dead-letters/data-retention/purge.jsonl');
  });

  it('refuses a --data that is not JSON before calling anyone', async () => {
    await expect(new CommandTaskRun(recordingPresenter()).execute({ taskName: 't', triggerId: 's', data: '{nope', port })).rejects.toThrow(UserError);
    await expect(new CommandTaskRun(recordingPresenter()).execute({ taskName: 't', triggerId: 's', data: '{nope', port })).rejects.toThrow(/--data must be JSON; received "\{nope"/);
    expect(requests).toEqual([]);
  });

  it('hands a 404 of the route to the unknown-trigger presenter, and a port nobody listens on to the not-running one', async () => {
    answer = { status: 404, body: JSON.stringify({ code: 'unknown-trigger', error: 'Task "x" declares no trigger "nightly". Its triggers: schedule.' }) };
    const presenter = recordingPresenter();
    await new CommandTaskRun(presenter).execute({ taskName: 'x', triggerId: 'nightly', port });
    expect(presenter.unknown).toEqual(['Task "x" declares no trigger "nightly". Its triggers: schedule.']);
    expect(presenter.runs).toEqual([]);

    await new CommandTaskRun(presenter).execute({ taskName: 'x', triggerId: 'nightly', port: (await freePort()) });
    expect(presenter.notRunning).toEqual([`walde dev is not running on port ${presenter.notRunning[0].match(/port (\d+)/)?.[1]}. Start it with: walde dev`]);
  });

  it('the human presenter prints the outcome line and sets the exit code the outcome asks for', async () => {
    answer = { status: 200, body: JSON.stringify({ task: 'nightly-digest', triggerId: 'schedule', outcome: { kind: 'succeeded', durationMs: 12 } }) };
    await new CommandTaskRun(new TriggerRunPresenterV1()).execute({ taskName: 'nightly-digest', triggerId: 'schedule', port });
    expect(lines).toEqual(['nightly-digest/schedule (schedule): succeeded in 12 ms']);
    expect(process.exitCode).toBe(0);

    process.exitCode = undefined;
    answer = { status: 200, body: JSON.stringify({ task: 'data-retention', triggerId: 'purge', outcome: { kind: 'rejected', reason: 'invalid-input', message: 'Invalid input: olderThanDays (Expected number, received string)', issues: [] }, deadLetter: 'dev/cloud/.walde/dead-letters/data-retention/purge.jsonl' }) };
    await new CommandTaskRun(new TriggerRunPresenterV1()).execute({ taskName: 'data-retention', triggerId: 'purge', port });
    expect(lines[1]).toBe('data-retention/purge (schedule): rejected: Invalid input: olderThanDays (Expected number, received string) — saved to dev/cloud/.walde/dead-letters/data-retention/purge.jsonl');
    expect(process.exitCode).toBe(1);

    process.exitCode = undefined;
    answer = { status: 200, body: JSON.stringify({ task: 't', triggerId: 's', outcome: { kind: 'failed', message: 'boom', durationMs: 3 } }) };
    await new CommandTaskRun(new TriggerRunPresenterV1()).execute({ taskName: 't', triggerId: 's', port });
    expect(lines[2]).toBe('t/s (schedule): failed: boom');
    answer = { status: 200, body: JSON.stringify({ task: 't', triggerId: 's', outcome: { kind: 'misconfigured', reason: 'invalid-environment', message: 'no key' } }) };
    await new CommandTaskRun(new TriggerRunPresenterV1()).execute({ taskName: 't', triggerId: 's', port });
    expect(lines[3]).toBe('t/s (schedule): misconfigured (invalid-environment): no key');
    expect(process.exitCode).toBe(1);

    process.exitCode = undefined;
    answer = { status: 404, body: JSON.stringify({ code: 'unknown-task', error: 'Task "oops" declares no trigger walde dev delivers.' }) };
    await new CommandTaskRun(new TriggerRunPresenterV1()).execute({ taskName: 'oops', triggerId: 'schedule', port });
    expect(errors).toEqual(['Task "oops" declares no trigger walde dev delivers.']);
    expect(process.exitCode).toBe(1);
  });

  it('the JSON presenter prints the outcome document on one line, with the dead letter beside it when there is one', async () => {
    answer = { status: 200, body: JSON.stringify({ task: 'nightly-digest', triggerId: 'schedule', outcome: { kind: 'succeeded', durationMs: 12 } }) };
    await new CommandTaskRun(new TriggerRunPresenterJson()).execute({ taskName: 'nightly-digest', triggerId: 'schedule', port });
    expect(lines).toEqual(['{"task":"nightly-digest","triggerId":"schedule","outcome":{"kind":"succeeded","durationMs":12}}']);
    expect(process.exitCode).toBe(0);

    process.exitCode = undefined;
    answer = { status: 404, body: JSON.stringify({ code: 'unknown-trigger', error: 'Task "x" declares no trigger "nightly". Its triggers: schedule.' }) };
    await new CommandTaskRun(new TriggerRunPresenterJson()).execute({ taskName: 'x', triggerId: 'nightly', port });
    expect(lines[1]).toBe('{"error":"Task \\"x\\" declares no trigger \\"nightly\\". Its triggers: schedule."}');
    expect(process.exitCode).toBe(1);
    void exitCodes;
  });

});

/** The event trigger of `walde task run` (spec `issues/2026-12-15-scheduled-event-triggers`, part 3). */
describe('CommandTaskRun: an event trigger', () => {
  let server: http.Server | null = null;
  let port: number;
  let answer: { status: number; body: string };
  const lines: string[] = [];

  beforeEach(async () => {
    lines.length = 0;
    process.exitCode = undefined;
    vi.spyOn(console, 'log').mockImplementation((line: string) => {
      lines.push(String(line));
    });
    port = await freePort();
    server = http.createServer((request, response) => {
      request.resume();
      request.on('end', () => {
        response.statusCode = answer.status;
        response.setHeader('Content-Type', 'application/json');
        response.end(answer.body);
      });
    });
    await new Promise<void>((resolve) => server!.listen(port, '127.0.0.1', () => resolve()));
  });

  afterEach(async () => {
    if (server !== null) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
    process.exitCode = undefined;
    vi.restoreAllMocks();
  });

  it('runs an event trigger with --data and prints it as an event', async () => {
    answer = { status: 200, body: JSON.stringify({ task: 'sync-crm', triggerId: 'on-lead', triggerKind: 'event', outcome: { kind: 'succeeded', durationMs: 9 } }) };

    await new CommandTaskRun(new TriggerRunPresenterV1()).execute({ taskName: 'sync-crm', triggerId: 'on-lead', data: '{"leadId":"l-2"}', port });

    expect(lines).toEqual(['sync-crm/on-lead (event): succeeded in 9 ms']);
    expect(process.exitCode).toBe(0);
  });

  it('requires --data with the message of the Surfaces when the server reports the event trigger was delivered without one', async () => {
    answer = { status: 400, body: JSON.stringify({ code: 'event-needs-data', error: 'An event trigger needs --data with the event payload.' }) };

    await expect(new CommandTaskRun(new TriggerRunPresenterV1()).execute({ taskName: 'sync-crm', triggerId: 'on-lead', port })).rejects.toThrow('An event trigger needs --data with the event payload.');
  });

  it('surfaces a body the server refused as a user error, and prints the kind in the JSON document', async () => {
    answer = { status: 400, body: JSON.stringify({ code: 'invalid-body', error: 'The body of an event trigger delivery must be a JSON object: the payload of the event.' }) };
    await expect(new CommandTaskRun(new TriggerRunPresenterV1()).execute({ taskName: 'sync-crm', triggerId: 'on-lead', data: '[1]', port })).rejects.toThrow('The body of an event trigger delivery must be a JSON object: the payload of the event.');

    answer = { status: 200, body: JSON.stringify({ task: 'sync-crm', triggerId: 'on-lead', triggerKind: 'event', outcome: { kind: 'succeeded', durationMs: 9 } }) };
    await new CommandTaskRun(new TriggerRunPresenterJson()).execute({ taskName: 'sync-crm', triggerId: 'on-lead', data: '{}', port });
    expect(lines).toEqual(['{"task":"sync-crm","triggerId":"on-lead","triggerKind":"event","outcome":{"kind":"succeeded","durationMs":9}}']);
  });
});
