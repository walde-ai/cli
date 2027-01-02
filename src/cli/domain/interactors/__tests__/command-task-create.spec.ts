import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CommandApiCreate } from '@/cli/domain/interactors/command-api-create';
import { CommandTaskCreate } from '@/cli/domain/interactors/command-task-create';
import { UserError } from '@/cli/domain/exceptions';

let workspaceDir: string;

function printedLines(): string[] {
  return vi.mocked(console.log).mock.calls.map((call) => String(call[0]));
}

describe('CommandTaskCreate and CommandApiCreate', () => {
  beforeEach(() => {
    workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-command-task-create-'));
    fs.writeFileSync(
      path.join(workspaceDir, 'walde.json'),
      JSON.stringify({ apiVersion: '2026-04-14', projectId: 'p', ui: { buildCommand: null, workingDirectory: './dev/ui', distFolder: 'dist' } }),
    );
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(workspaceDir, { recursive: true, force: true });
  });

  it('walde task create --name ContactForm --kind api scaffolds into dev/cloud/src/tasks/ and prints the expected summary', async () => {
    await new CommandTaskCreate().execute({ name: 'ContactForm', kind: 'api', targetPath: workspaceDir });

    expect(printedLines()).toEqual([
      "Created task 'ContactForm' (kind: api)",
      '  Task:      dev/cloud/src/tasks/contact-form.ts',
      '  Contracts: dev/cloud/src/contracts/contact-form.ts',
      '  Registry updated with key: contactForm',
    ]);
    expect(fs.existsSync(path.join(workspaceDir, 'dev/cloud/src/tasks/contact-form.ts'))).toBe(true);
    expect(fs.existsSync(path.join(workspaceDir, 'dev/cloud/src/contracts/contact-form.ts'))).toBe(true);
    expect(fs.readFileSync(path.join(workspaceDir, 'dev/ui/types/walde-cloud-api/index.d.ts'), 'utf8')).toContain('contactForm');
  });

  it('refuses unsupported task kinds before touching disk, listing supported kinds', async () => {
    await expect(
      new CommandTaskCreate().execute({ name: 'DailyDigest', kind: 'schedule', targetPath: workspaceDir }),
    ).rejects.toThrow(UserError);
    await expect(
      new CommandTaskCreate().execute({ name: 'DailyDigest', kind: 'schedule', targetPath: workspaceDir }),
    ).rejects.toThrow(/Supported kinds: api, task/);
    expect(fs.existsSync(path.join(workspaceDir, 'dev'))).toBe(false);
  });

  it('walde task create --kind task --trigger schedule --daily 08:00 --time-zone Europe/Rome scaffolds the scheduled task and prints its trigger', async () => {
    await new CommandTaskCreate().execute({ name: 'NightlyDigest', kind: 'task', trigger: 'schedule', daily: '08:00', timeZone: 'Europe/Rome', targetPath: workspaceDir });

    expect(printedLines()).toEqual([
      "Created task 'NightlyDigest' (kind: task)",
      '  Task:       dev/cloud/src/tasks/nightly-digest.ts',
      '  Trigger:    schedule (every day at 08:00 Europe/Rome)',
      '  Trigger id: schedule',
    ]);
    const taskFile = fs.readFileSync(path.join(workspaceDir, 'dev/cloud/src/tasks/nightly-digest.ts'), 'utf8');
    expect(taskFile).toContain("WaldeTrigger.schedule('schedule', WaldeSchedule.daily().at('08:00').inTimeZone('Europe/Rome'))");
    expect(taskFile).toContain('readonly inputSchema = WaldeInput.none();');
    expect(fs.existsSync(path.join(workspaceDir, 'dev/cloud/src/contracts'))).toBe(false);
  });

  it('walde task create --kind task --trigger schedule --every 1d --trigger-id purge writes the interval under the id given', async () => {
    await new CommandTaskCreate().execute({ name: 'DataRetention', kind: 'task', trigger: 'schedule', every: '1d', triggerId: 'purge', targetPath: workspaceDir });

    expect(printedLines()).toEqual([
      "Created task 'DataRetention' (kind: task)",
      '  Task:       dev/cloud/src/tasks/data-retention.ts',
      '  Trigger:    schedule (every 1 day)',
      '  Trigger id: purge',
    ]);
    expect(fs.readFileSync(path.join(workspaceDir, 'dev/cloud/src/tasks/data-retention.ts'), 'utf8')).toContain("WaldeTrigger.schedule('purge', WaldeSchedule.every(1).days())");
  });

  it('maps every --every unit to its schedule, as the spec reads them', async () => {
    await new CommandTaskCreate().execute({ name: 'QuarterHour', kind: 'task', trigger: 'schedule', every: '15m', targetPath: workspaceDir });
    await new CommandTaskCreate().execute({ name: 'BiHourly', kind: 'task', trigger: 'schedule', every: '2h', targetPath: workspaceDir });

    expect(printedLines()[2]).toBe('  Trigger:    schedule (every 15 minutes)');
    expect(printedLines()[6]).toBe('  Trigger:    schedule (every 2 hours)');
  });

  it('walde task create --kind task --trigger schedule without a when refuses with the message that says why, before touching disk', async () => {
    for (const options of [
      {},
      { daily: '08:00' },
      { timeZone: 'Europe/Rome' },
      { every: '1d', daily: '08:00', timeZone: 'Europe/Rome' },
    ]) {
      await expect(
        new CommandTaskCreate().execute({ name: 'Oops', kind: 'task', trigger: 'schedule', targetPath: workspaceDir, ...options }),
        JSON.stringify(options),
      ).rejects.toThrow('walde task create --trigger schedule requires --every <duration> (15m, 2h, 1d) or --daily <HH:MM> with --time-zone <name>: a schedule runs on its own once deployed, so choose when.');
    }
    expect(fs.existsSync(path.join(workspaceDir, 'dev'))).toBe(false);
  });

  it('refuses a plain task without its trigger, a trigger on an API, an unsupported trigger, a malformed duration, a bad time or zone and a bad id, before touching disk', async () => {
    await expect(new CommandTaskCreate().execute({ name: 'Digest', kind: 'task', targetPath: workspaceDir })).rejects.toThrow(/--kind task requires --trigger schedule/);
    await expect(new CommandTaskCreate().execute({ name: 'ContactForm', kind: 'api', trigger: 'schedule', every: '1d', targetPath: workspaceDir })).rejects.toThrow(/--trigger schedule is for --kind task/);
    await expect(new CommandTaskCreate().execute({ name: 'Digest', kind: 'task', trigger: 'cron', every: '1d', targetPath: workspaceDir })).rejects.toThrow(/Unsupported trigger 'cron' for --kind task. Supported triggers: schedule/);
    await expect(new CommandTaskCreate().execute({ name: 'Digest', kind: 'task', trigger: 'schedule', every: '1 week', targetPath: workspaceDir })).rejects.toThrow(/--every must be a duration such as 15m, 2h or 1d; received "1 week"/);
    await expect(new CommandTaskCreate().execute({ name: 'Digest', kind: 'task', trigger: 'schedule', every: '0m', targetPath: workspaceDir })).rejects.toThrow(/WaldeSchedule\.every\(0\)/);
    await expect(new CommandTaskCreate().execute({ name: 'Digest', kind: 'task', trigger: 'schedule', daily: '8:00', timeZone: 'UTC', targetPath: workspaceDir })).rejects.toThrow(/WaldeSchedule\.daily\(\)\.at\("8:00"\)/);
    await expect(new CommandTaskCreate().execute({ name: 'Digest', kind: 'task', trigger: 'schedule', daily: '08:00', timeZone: 'Mars/Olympus', targetPath: workspaceDir })).rejects.toThrow(/is not a time zone Intl\.DateTimeFormat accepts/);
    await expect(new CommandTaskCreate().execute({ name: 'Digest', kind: 'task', trigger: 'schedule', every: '1d', triggerId: 'Bad Id', targetPath: workspaceDir })).rejects.toThrow(/--trigger-id to be 1 to 30 lowercase letters/);
    expect(fs.existsSync(path.join(workspaceDir, 'dev'))).toBe(false);
  });
  it('CommandApiCreate writes to apis/ when apis/ exists and tasks/ does not, and to tasks/ otherwise', async () => {
    // Fresh workspace -> dev/cloud/src/tasks/
    await new CommandApiCreate().execute({ name: 'GreetApi', targetPath: workspaceDir });
    expect(fs.existsSync(path.join(workspaceDir, 'dev/cloud/src/tasks/greet-api.ts'))).toBe(true);
    expect(printedLines()).toContain('  Handler:   dev/cloud/src/tasks/greet-api.ts');

    // Legacy workspace with apis/ and no tasks/ -> dev/cloud/src/apis/
    const legacyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-command-api-legacy-'));
    try {
      fs.mkdirSync(path.join(legacyDir, 'dev/cloud/src/apis'), { recursive: true });
      vi.mocked(console.log).mockClear();
      await new CommandApiCreate().execute({ name: 'StatusApi', targetPath: legacyDir });
      expect(fs.existsSync(path.join(legacyDir, 'dev/cloud/src/apis/status-api.ts'))).toBe(true);
      expect(printedLines()).toContain('  Handler:   dev/cloud/src/apis/status-api.ts');
    } finally {
      fs.rmSync(legacyDir, { recursive: true, force: true });
    }
  });

});

/**
 * `walde task create --kind task --trigger event --event <name>` (spec
 * `issues/2026-12-15-scheduled-event-triggers`, part 3): the definition
 * file of the event, the task that subscribes to it, and the summary the
 * Surfaces show.
 */
describe('CommandTaskCreate: an event trigger', () => {
  beforeEach(() => {
    workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-command-task-create-event-'));
    fs.writeFileSync(
      path.join(workspaceDir, 'walde.json'),
      JSON.stringify({ apiVersion: '2026-04-14', projectId: 'p', ui: { buildCommand: null, workingDirectory: './dev/ui', distFolder: 'dist' } }),
    );
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(workspaceDir, { recursive: true, force: true });
  });

  it('scaffolds the event definition and the task that subscribes to it, and prints the summary of the Surfaces', async () => {
    await new CommandTaskCreate().execute({ name: 'OnLeadCreated', kind: 'task', trigger: 'event', event: 'lead.created', targetPath: workspaceDir });

    expect(printedLines()).toEqual([
      "Created task 'OnLeadCreated' (kind: task)",
      '  Task:       dev/cloud/src/tasks/on-lead-created.ts',
      '  Contracts:  dev/cloud/src/contracts/lead-created.ts',
      '  Event:      lead.created',
      '  Trigger id: on-lead-created',
    ]);
    expect(fs.readFileSync(path.join(workspaceDir, 'dev/cloud/src/contracts/lead-created.ts'), 'utf8')).toContain("export const LeadCreated = WaldeEvent.define({ name: 'lead.created', payload: LeadCreatedPayloadSchema });");
    const task = fs.readFileSync(path.join(workspaceDir, 'dev/cloud/src/tasks/on-lead-created.ts'), 'utf8');
    expect(task).toContain("WaldeTrigger.event('on-lead-created', LeadCreated)");
    expect(task).toContain('readonly inputSchema = LeadCreatedPayloadSchema;');
    expect(fs.existsSync(path.join(workspaceDir, 'dev/ui/types/walde-cloud-api/index.d.ts'))).toBe(false);
  });

  it('takes --trigger-id over the default on-<event>, and refuses an event without --event, a reserved name, and a name with the wrong shape', async () => {
    await new CommandTaskCreate().execute({ name: 'OnOrderPaid', kind: 'task', trigger: 'event', event: 'order.paid', triggerId: 'paid', targetPath: workspaceDir });
    expect(printedLines()[4]).toBe('  Trigger id: paid');
    expect(fs.readFileSync(path.join(workspaceDir, 'dev/cloud/src/tasks/on-order-paid.ts'), 'utf8')).toContain("WaldeTrigger.event('paid', OrderPaid)");

    await expect(new CommandTaskCreate().execute({ name: 'OnLead', kind: 'task', trigger: 'event', targetPath: workspaceDir })).rejects.toThrow('walde task create --trigger event requires --event <name>: the event the task subscribes to, as lead.created.');
    await expect(new CommandTaskCreate().execute({ name: 'OnLead', kind: 'task', trigger: 'event', event: 'notification.admin', targetPath: workspaceDir })).rejects.toThrow(/belongs to the platform/);
    await expect(new CommandTaskCreate().execute({ name: 'OnLead', kind: 'task', trigger: 'event', event: 'Lead.Created', targetPath: workspaceDir })).rejects.toThrow(/--event must be an event name matching/);
    await expect(new CommandTaskCreate().execute({ name: 'OnLead', kind: 'task', trigger: 'schedule', event: 'lead.created', every: '15m', targetPath: workspaceDir })).rejects.toThrow('--event is for --trigger event');
    await expect(new CommandTaskCreate().execute({ name: 'OnLead', kind: 'task', targetPath: workspaceDir })).rejects.toThrow('--trigger schedule, --trigger event, --trigger whatsapp or --trigger stripe');
  });

  it('writes a task that answers customers for --trigger whatsapp, and no contracts file, because the SDK defines the event', async () => {
    await new CommandTaskCreate().execute({ name: 'AnswerCustomer', kind: 'task', trigger: 'whatsapp', targetPath: workspaceDir });

    expect(printedLines()).toEqual([
      "Created task 'AnswerCustomer' (kind: task)",
      '  Task:       dev/cloud/src/tasks/answer-customer.ts',
      '  Event:      walde.whatsapp.message',
      '  Trigger id: on-whatsapp',
    ]);
    expect(fs.existsSync(path.join(workspaceDir, 'dev/cloud/src/contracts'))).toBe(false);
    expect(fs.readFileSync(path.join(workspaceDir, 'dev/cloud/src/tasks/answer-customer.ts'), 'utf8')).toContain('readonly permissions = [WaldeWhatsApp.grant().send()] as const;');

    await expect(new CommandTaskCreate().execute({ name: 'Other', kind: 'task', trigger: 'whatsapp', event: 'lead.created', targetPath: workspaceDir })).rejects.toThrow('--event is for --trigger event');
    await new CommandTaskCreate().execute({ name: 'Archive', kind: 'task', trigger: 'whatsapp', triggerId: 'archive', targetPath: workspaceDir });
    expect(fs.readFileSync(path.join(workspaceDir, 'dev/cloud/src/tasks/archive.ts'), 'utf8')).toContain("WaldeTrigger.event('archive', WaldeWhatsApp.Message)");
  });

  it('writes a task that reads a paid checkout for --trigger stripe, and names the package that it needs', async () => {
    await new CommandTaskCreate().execute({ name: 'FulfilOrder', kind: 'task', trigger: 'stripe', targetPath: workspaceDir });

    expect(printedLines()).toEqual([
      "Created task 'FulfilOrder' (kind: task)",
      '  Task:       dev/cloud/src/tasks/fulfil-order.ts',
      '  Event:      walde.stripe.checkout.session.completed',
      '  Trigger id: on-paid',
      '  Needs:      the package stripe (npm install stripe in dev/cloud)',
    ]);
    const task = fs.readFileSync(path.join(workspaceDir, 'dev/cloud/src/tasks/fulfil-order.ts'), 'utf8');
    expect(task).toContain("import Stripe from 'stripe';");
    expect(task).toContain("WaldeTrigger.event('on-paid', Paid)");
    await expect(new CommandTaskCreate().execute({ name: 'Other', kind: 'task', trigger: 'stripe', event: 'lead.created', targetPath: workspaceDir })).rejects.toThrow('--event is for --trigger event');
  });

  it('refuses to overwrite an event definition the workspace already holds', async () => {
    await new CommandTaskCreate().execute({ name: 'OnLeadCreated', kind: 'task', trigger: 'event', event: 'lead.created', targetPath: workspaceDir });

    await expect(new CommandTaskCreate().execute({ name: 'SyncCrm', kind: 'task', trigger: 'event', event: 'lead.created', targetPath: workspaceDir })).rejects.toThrow('An event definition already exists at dev/cloud/src/contracts/lead-created.ts; import its constant and pass --trigger-id to add a trigger, or choose another --event.');
    expect(fs.existsSync(path.join(workspaceDir, 'dev/cloud/src/tasks/sync-crm.ts'))).toBe(false);
  });
});
