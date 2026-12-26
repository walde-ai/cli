import * as fs from 'fs';
import * as http from 'http';
import * as net from 'net';
import * as os from 'os';
import * as path from 'path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ok, err } from '@walde.ai/sdk';
import { LocalEventsFuture } from '@walde.ai/sdk';
import { LocalEventsHttpClient } from '@walde.ai/sdk';
import { WaldeConfigurationError } from '@walde.ai/sdk';

import { CommandEventEmit } from '@/cli/domain/interactors/command-event-emit';
import { UserError } from '@/cli/domain/exceptions';
import { EventEmitPresenterJson } from '@/cli/infra/presenters/event-emit-presenter-json';
import { EventEmitPresenterV1 } from '@/cli/infra/presenters/event-emit-presenter-v1';
import type { EventEmitDocument, IEventEmitPresenter } from '@/cli/domain/ports/presenters/i-event-emit-presenter';

/**
 * `walde event emit` (spec `issues/2026-12-15-scheduled-event-triggers`, part 3):
 * the workspace's subscribed names are read before any request, a name
 * nothing subscribes to is refused, and a publication is posted to the dev
 * server's event route and answered with one line per delivery. The dev
 * server here is a stand-in that answers the route's documents; the tasks
 * of the workspace are read through a stand-in in place of the descriptor
 * runner, which the SDK's own suite covers.
 */

const TRIGGERED = `__triggered__`;

vi.mock('@walde.ai/sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@walde.ai/sdk')>();
  return {
    ...actual,
    MakeWaldeWorkspace: vi.fn(() => ({
      localTasks: () => ({
        triggers: () => ({
          resolve: async () => ok((globalThis as { __tasks?: unknown }).__tasks ?? []),
        }),
      }),
      localEvents: (params: { port?: number }) => new LocalEventsFuture(params, new LocalEventsHttpClient({ baseUrl: `http://127.0.0.1:${params.port ?? 3001}`, fetchImpl: fetch })),
    })),
  };
});

const DOCUMENT = {
  eventId: '94d1b0f2-1c1e-4a3a-9d0b-2f3f6c7c8e9a',
  delivered: [
    { task: 'sync-crm', triggerId: 'on-lead', outcome: { kind: 'succeeded', durationMs: 8 } },
  ],
};

const TASKS = [
  { taskName: 'sync-crm', triggers: [{ id: 'poll', kind: 'schedule' }, { id: 'on-lead', kind: 'event', eventName: 'lead.created' }] },
  { taskName: 'nightly-digest', triggers: [{ id: 'nightly', kind: 'schedule' }] },
];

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

describe('CommandEventEmit', () => {
  let server: http.Server | null = null;
  let port: number;
  const requests: { url: string; body: string }[] = [];
  let answer: { status: number; body: string };
  const lines: string[] = [];
  const errors: string[] = [];

  beforeEach(async () => {
    requests.length = 0;
    lines.length = 0;
    errors.length = 0;
    process.exitCode = undefined;
    (globalThis as { __tasks?: unknown }).__tasks = TASKS;
    answer = { status: 200, body: JSON.stringify(DOCUMENT) };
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
    delete (globalThis as { __tasks?: unknown }).__tasks;
    process.exitCode = undefined;
    vi.restoreAllMocks();
  });

  function recordingPresenter(): IEventEmitPresenter & { published: EventEmitDocument[]; unknown: string[]; notRunning: string[] } {
    return {
      published: [],
      unknown: [],
      notRunning: [],
      presentPublished(document) {
        this.published.push(document);
      },
      presentUnknownEvent(message) {
        this.unknown.push(message);
      },
      presentDevNotRunning(message) {
        this.notRunning.push(message);
      },
    };
  }

  it('publishes to the event route with the payload, and answers the publication with its deliveries', async () => {
    const presenter = recordingPresenter();

    await new CommandEventEmit(presenter).execute({ name: 'lead.created', data: '{"leadId":"l-1"}', targetPath: '/project', port });

    expect(requests).toEqual([{ url: '/_walde/dev/events/lead.created', body: '{"leadId":"l-1"}' }]);
    expect(presenter.published).toEqual([{ name: 'lead.created', eventId: DOCUMENT.eventId, delivered: DOCUMENT.delivered }]);
    expect(presenter.unknown).toEqual([]);
  });

  it('refuses a name no task subscribes to before any request, naming what the workspace subscribes to', async () => {
    const presenter = recordingPresenter();

    await new CommandEventEmit(presenter).execute({ name: 'lead.creted', data: '{"leadId":"l-1"}', targetPath: '/project', port });

    expect(presenter.unknown).toEqual(['No task subscribes to lead.creted. Subscribed events: lead.created.']);
    expect(requests).toEqual([]);
    expect(presenter.published).toEqual([]);
  });

  it('asks the dev server about an event that only a workflow may subscribe to, and names the runs it started', async () => {
    const project = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-event-emit-'));
    fs.mkdirSync(path.join(project, 'dev/cloud/src/workflows'), { recursive: true });
    fs.writeFileSync(path.join(project, 'dev/cloud/src/workflows/triage.ts'), '');
    answer = { status: 200, body: JSON.stringify({ eventId: 'e-3', delivered: [], started: [{ workflow: 'triage', caseReference: 9 }] }) };

    try {
      await new CommandEventEmit(new EventEmitPresenterV1()).execute({ name: 'order.paid', data: '{}', targetPath: project, port });
      await new CommandEventEmit(new EventEmitPresenterJson()).execute({ name: 'order.paid', data: '{}', targetPath: project, port });
      expect(lines).toEqual([
        'Published order.paid (event e-3) to 0 tasks',
        'Started triage on case #9',
        '{"name":"order.paid","eventId":"e-3","delivered":[],"started":[{"workflow":"triage","caseReference":9}]}',
      ]);

      answer = { status: 404, body: JSON.stringify({ code: 'unknown-event', error: 'No task or workflow subscribes to order.paid.' }) };
      const presenter = recordingPresenter();
      await new CommandEventEmit(presenter).execute({ name: 'order.paid', data: '{}', targetPath: project, port });
      expect(presenter.unknown).toEqual(['No task or workflow subscribes to order.paid.']);
    } finally {
      fs.rmSync(project, { recursive: true, force: true });
    }
  });

  it('refuses a workspace that subscribes to no event with the command that creates a subscriber', async () => {
    const presenter = recordingPresenter();
    (globalThis as { __tasks?: unknown }).__tasks = [{ taskName: 'nightly-digest', triggers: [{ id: 'nightly', kind: 'schedule' }] }];

    await new CommandEventEmit(presenter).execute({ name: 'lead.created', data: '{}', targetPath: '/project', port });

    expect(presenter.unknown[0]).toContain('This workspace subscribes to none; create a task with walde task create --kind task --trigger event --event <name>.');
  });

  it('requires --data with a JSON object, before reading the workspace', async () => {
    const presenter = recordingPresenter();

    await expect(new CommandEventEmit(presenter).execute({ name: 'lead.created', targetPath: '/project', port })).rejects.toThrow('walde event emit requires --data with the event payload, as a JSON object; received none.');
    await expect(new CommandEventEmit(presenter).execute({ name: 'lead.created', data: '{nope', targetPath: '/project', port })).rejects.toThrow(/--data must be JSON/);
    await expect(new CommandEventEmit(presenter).execute({ name: 'lead.created', data: '[1]', targetPath: '/project', port })).rejects.toThrow('--data must be a JSON object');
    expect(requests).toEqual([]);
  });

  it('maps a dev server that is not running to the presenter, and a refusal of the route to its message', async () => {
    const presenter = recordingPresenter();

    await new CommandEventEmit(presenter).execute({ name: 'lead.created', data: '{}', targetPath: '/project', port: port + 1 });
    expect(presenter.notRunning).toEqual([`walde dev is not running on port ${port + 1}. Start it with: walde dev`]);

    answer = { status: 400, body: JSON.stringify({ code: 'invalid-body', error: 'The body of an event publication must be a JSON object: the payload of the event.' }) };
    await new CommandEventEmit(presenter).execute({ name: 'lead.created', data: '{}', targetPath: '/project', port });
    expect(presenter.unknown).toEqual(['The body of an event publication must be a JSON object: the payload of the event.']);
  });

  it('the human presenter prints the lines of the Surfaces and exits 0 whatever a subscriber did', async () => {
    await new CommandEventEmit(new EventEmitPresenterV1()).execute({ name: 'lead.created', data: '{}', targetPath: '/project', port });
    expect(lines).toEqual([
      `Published lead.created (event ${DOCUMENT.eventId}) to 1 task`,
      '  sync-crm/on-lead  succeeded in 8 ms',
    ]);
    expect(process.exitCode).toBe(0);

    answer = { status: 200, body: JSON.stringify({ eventId: 'e-2', delivered: [
      { task: 'a-subscriber', triggerId: 'on-lead', outcome: { kind: 'succeeded', durationMs: 3 } },
      { task: 'sync-crm', triggerId: 'on-lead', outcome: { kind: 'rejected', reason: 'invalid-input', message: 'Invalid input: leadId (Required)', issues: [] }, deadLetter: 'dev/cloud/.walde/dead-letters/sync-crm/on-lead.jsonl' },
    ] }) };
    lines.length = 0;
    await new CommandEventEmit(new EventEmitPresenterV1()).execute({ name: 'lead.created', data: '{}', targetPath: '/project', port });
    expect(lines).toEqual([
      'Published lead.created (event e-2) to 2 tasks',
      '  a-subscriber/on-lead  succeeded in 3 ms',
      '  sync-crm/on-lead  rejected: Invalid input: leadId (Required) — saved to dev/cloud/.walde/dead-letters/sync-crm/on-lead.jsonl',
    ]);
    expect(process.exitCode).toBe(0);

    new EventEmitPresenterV1().presentUnknownEvent('No task subscribes to lead.creted. Subscribed events: lead.created.');
    expect(errors).toEqual(['No task subscribes to lead.creted. Subscribed events: lead.created.']);
    expect(process.exitCode).toBe(1);
  });

  it('the JSON presenter prints the name, the event id and the deliveries', async () => {
    await new CommandEventEmit(new EventEmitPresenterJson()).execute({ name: 'lead.created', data: '{}', targetPath: '/project', port });

    expect(lines).toEqual([JSON.stringify({ name: 'lead.created', eventId: DOCUMENT.eventId, delivered: DOCUMENT.delivered })]);
    new EventEmitPresenterJson().presentDevNotRunning('walde dev is not running on port 3001. Start it with: walde dev');
    expect(lines[1]).toBe(JSON.stringify({ error: 'walde dev is not running on port 3001. Start it with: walde dev' }));
    expect(process.exitCode).toBe(1);
  });

  it('surfaces a workspace whose tasks cannot be read as a user error', async () => {
    const presenter = recordingPresenter();
    vi.mocked((await import('@walde.ai/sdk')).MakeWaldeWorkspace).mockReturnValueOnce({
      localTasks: () => ({ triggers: () => ({ resolve: async () => err('The cloud code cannot be read. The task file "x.ts" declares the trigger id "Bad" …') }) }),
      localEvents: () => {
        throw new Error('not reached');
      },
    } as never);

    await expect(new CommandEventEmit(presenter).execute({ name: 'lead.created', data: '{}', targetPath: '/project', port })).rejects.toThrow(UserError);
    expect(requests).toEqual([]);
  });
});
