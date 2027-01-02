import * as path from 'path';

import { FileWorkspaceConfigRepo, MakeWaldeWorkspace, TaskKind, WaldeSchedule, WaldeStripe, WaldeWhatsApp } from '@walde.ai/sdk';
import type { ScaffoldTaskEventTrigger, ScaffoldTaskScheduleTrigger, ScaffoldTaskTrigger } from '@walde.ai/sdk';
import { defaultEventTriggerIdOf } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';

const SUPPORTED_TASK_KINDS: readonly TaskKind[] = Object.freeze(['api', 'task'] as const);

/** What `--trigger` takes for `--kind task`: a schedule that says when it runs, an event it subscribes to, the messages of customers on WhatsApp, or the payments on Stripe. */
const SUPPORTED_TASK_TRIGGER_KINDS: readonly string[] = Object.freeze(['schedule', 'event', 'whatsapp', 'stripe'] as const);

/** The default id of the trigger a scaffold writes, overridden by `--trigger-id`. */
const DEFAULT_TRIGGER_ID = 'schedule';

/** The same for `--trigger whatsapp`. */
const DEFAULT_WHATSAPP_TRIGGER_ID = 'on-whatsapp';

/** The same for `--trigger stripe`. */
const DEFAULT_STRIPE_TRIGGER_ID = 'on-paid';

/** A duration as `--every` takes it: a count and `m`, `h` or `d`. */
const DURATION_PATTERN = /^(\d+)(m|h|d)$/;

/** The message a scheduled task without a when gets: the scaffold never writes a recurring schedule unasked. */
const REQUIRES_WHEN = 'walde task create --trigger schedule requires --every <duration> (15m, 2h, 1d) or --daily <HH:MM> with --time-zone <name>: a schedule runs on its own once deployed, so choose when.';

export interface CommandTaskCreateOptions {
  /** PascalCase class name for the task (e.g. "ContactForm") */
  name: string;
  /** Task kind; `api`, or `task` under a trigger */
  kind: string;
  /** Optional explicit target path; defaults to the nearest workspace root */
  targetPath?: string;
  /** The trigger a plain task runs under: `schedule`, `event`, `whatsapp` or `stripe`. */
  trigger?: string;
  /** `--event <name>`: for `--trigger event`, the event the task subscribes to. */
  event?: string;
  /** `--every <duration>`: an interval, as `15m`, `2h` or `1d`. */
  every?: string;
  /** `--daily <HH:MM>`: every day at a wall-clock time, with `--time-zone`. */
  daily?: string;
  /** `--time-zone <name>`: the IANA zone of a calendar schedule. */
  timeZone?: string;
  /** `--trigger-id <id>`: the id of the trigger inside the task; `schedule` unless given. */
  triggerId?: string;
}

/** The trigger the scaffold writes for a plain task: the one `ScaffoldTask` takes. */
export type ScaffoldedTrigger = ScaffoldTaskTrigger;

/**
 * Command interactor for `walde task create --name <Name> --kind <kind>`.
 *
 * Validates that `--kind` is supported (`api`, or `task` under a trigger),
 * that a plain task names its trigger, that a schedule says when it runs
 * through exactly one way, and that an event names the event it subscribes
 * to, resolves the workspace root from the nearest
 * `walde.json`, and delegates scaffolding to
 * `MakeWaldeWorkspace().task({ name, kind, trigger, targetPath }).scaffold().resolve()`.
 *
 * A schedule trigger is never written without a when: a recurring schedule
 * deployed by accident runs on its own on every site the task is pushed to.
 */
export class CommandTaskCreate {
  async execute(options: CommandTaskCreateOptions): Promise<void> {
    if (!(SUPPORTED_TASK_KINDS as readonly string[]).includes(options.kind)) {
      throw new UserError(
        `Unsupported task kind '${options.kind}'. Supported kinds: ${SUPPORTED_TASK_KINDS.join(', ')}.`,
      );
    }

    const kind = options.kind as TaskKind;
    if (options.trigger !== 'event' && options.event !== undefined) {
      throw new UserError('walde task create --event is for --trigger event; a schedule is written with --every or --daily.');
    }
    const trigger = triggerOf(options);
    const targetPath = await this.resolveTargetPath(options.targetPath);

    const result = await MakeWaldeWorkspace()
      .task({ name: options.name, kind, targetPath, ...(trigger !== undefined ? { trigger } : {}) })
      .scaffold()
      .resolve();

    if (result.isErr()) {
      throw new UserError(result.unwrapErr());
    }

    const created = result.unwrap();
    console.log(`Created task '${created.className}' (kind: ${kind})`);
    if (created.trigger === undefined) {
      console.log(`  Task:      dev/cloud/src/${created.directory}/${created.kebab}.ts`);
      console.log(`  Contracts: dev/cloud/src/contracts/${created.kebab}.ts`);
      console.log(`  Registry updated with key: ${created.camel}`);
      return;
    }
    // A plain task: its trigger beside the task, aligned with `Trigger:`.
    console.log(`  Task:       dev/cloud/src/${created.directory}/${created.kebab}.ts`);
    if (created.trigger.kind === 'event') {
      if (created.trigger.eventDefinitionFile !== undefined) {
        console.log(`  Contracts:  ${created.trigger.eventDefinitionFile}`);
      }
      console.log(`  Event:      ${created.trigger.description}`);
      console.log(`  Trigger id: ${created.trigger.id}`);
      if (options.trigger === 'stripe') {
        console.log('  Needs:      the package stripe (npm install stripe in dev/cloud)');
      }
      return;
    }
    console.log(`  Trigger:    ${created.trigger.kind} (${created.trigger.description})`);
    console.log(`  Trigger id: ${created.trigger.id}`);
  }

  private async resolveTargetPath(explicitPath?: string): Promise<string> {
    if (explicitPath) {
      return path.resolve(explicitPath);
    }

    const repo = new FileWorkspaceConfigRepo();
    const found = await repo.findWorkspaceWithRoot();

    if (!found) {
      throw new UserError(
        'No walde.json found in current directory or any parent directory. ' +
          'Run `walde init` first or pass --target-path.',
      );
    }

    return found.rootPath;
  }
}

/**
 * The trigger a plain task is scaffolded under, or undefined for an API.
 * A plain task must name one; a schedule must say when it runs, through
 * exactly one of `--every` and `--daily` with `--time-zone`, and an event
 * must name the event it subscribes to through `--event`.
 */
export function triggerOf(options: CommandTaskCreateOptions): ScaffoldedTrigger | undefined {
  if (options.trigger === undefined) {
    if (options.kind === 'task') {
      throw new UserError('walde task create --kind task requires --trigger schedule, --trigger event, --trigger whatsapp or --trigger stripe: a task runs when a trigger says so.');
    }
    return undefined;
  }
  if (options.kind !== 'task') {
    throw new UserError(`walde task create --trigger ${options.trigger} is for --kind task; an API is reached over HTTP and takes no trigger.`);
  }
  if (!SUPPORTED_TASK_TRIGGER_KINDS.includes(options.trigger)) {
    throw new UserError(
      `Unsupported trigger '${options.trigger}' for --kind task. Supported triggers: ${SUPPORTED_TASK_TRIGGER_KINDS.join(', ')}.`,
    );
  }
  if (options.trigger === 'whatsapp') {
    return { kind: 'event', id: options.triggerId ?? DEFAULT_WHATSAPP_TRIGGER_ID, eventName: WaldeWhatsApp.Message.name };
  }
  if (options.trigger === 'stripe') {
    return { kind: 'event', id: options.triggerId ?? DEFAULT_STRIPE_TRIGGER_ID, eventName: WaldeStripe.event('checkout.session.completed').name };
  }
  if (options.trigger === 'event') {
    if (options.event === undefined) {
      throw new UserError('walde task create --trigger event requires --event <name>: the event the task subscribes to, as lead.created.');
    }
    const trigger: ScaffoldTaskEventTrigger = { kind: 'event', id: options.triggerId ?? defaultEventTriggerIdOf(options.event), eventName: options.event };
    return trigger;
  }
  const trigger: ScaffoldTaskScheduleTrigger = { kind: 'schedule', id: options.triggerId ?? DEFAULT_TRIGGER_ID, schedule: scheduleOf(options) };
  return trigger;
}

/**
 * The schedule `--trigger schedule` asks for: `--every <duration>` as an
 * interval, or `--daily <HH:MM>` with `--time-zone <name>`; exactly one of
 * the two. The builder validates the values and names the one it refuses.
 */
export function scheduleOf(options: CommandTaskCreateOptions): WaldeSchedule {
  const every = options.every;
  const daily = options.daily;
  const timeZone = options.timeZone;
  if ((every === undefined && (daily === undefined || timeZone === undefined)) || (every !== undefined && daily !== undefined)) {
    throw new UserError(REQUIRES_WHEN);
  }
  if (every !== undefined) {
    const match = DURATION_PATTERN.exec(every);
    if (match === null) {
      throw new UserError(`walde task create --every must be a duration such as 15m, 2h or 1d; received "${every}".`);
    }
    const count = Number(match[1]);
    if (match[2] === 'm') {
      return WaldeSchedule.every(count).minutes();
    }
    if (match[2] === 'h') {
      return WaldeSchedule.every(count).hours();
    }
    return WaldeSchedule.every(count).days();
  }
  try {
    return WaldeSchedule.daily().at(daily as string).inTimeZone(timeZone as string);
  } catch (error) {
    throw new UserError(error instanceof Error ? error.message : String(error));
  }
}
