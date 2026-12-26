import { describe, expect, it } from 'vitest';
import { WaldeCaseError, WaldeNetworkError, WaldeSystemError, WaldeValidationError, type WaldeCaseEvent } from '@walde.ai/sdk';

import type { IWaitClock } from '@/cli/domain/ports/out/wait-clock';
import type { PresentCaseEventsInput } from '@/cli/domain/ports/presenters/i-case-presenter';

import { CommandCaseEvents, type CommandCaseEventsOptions } from '../command-case-events';
import { caseOf, eventOf, setupCaseCommand, type Answer, type CaseCommandSetup } from './case-command-fakes';

/** Following never ends by itself, so the clock ends it: the wait after the last answer of the test is Ctrl+C. */
class Interrupted extends Error {}

interface Followed extends CaseCommandSetup {
  readonly waits: readonly number[];
}

function clockUntil(interrupted: () => boolean, waits: number[]): IWaitClock {
  return {
    now: () => 0,
    sleep: async (ms) => {
      if (interrupted()) {
        throw new Interrupted();
      }
      waits.push(ms);
    },
  };
}

const page = (events: readonly WaldeCaseEvent[], cursors: { next?: string; follow?: string } = {}): object => ({
  items: events,
  nextCursor: cursors.next ?? '',
  followCursor: cursors.follow ?? 'f',
});

/** Runs the command against one answer after the other, and interrupts it when there are none left. */
async function follow(answers: readonly (object | Error)[], options: Partial<CommandCaseEventsOptions> = {}): Promise<Followed> {
  const waits: number[] = [];
  const setup: CaseCommandSetup = setupCaseCommand({ get: caseOf(), events: (_: unknown, before: number) => answers[before] });
  const clock = clockUntil(() => setup.requests.filter(([, op]) => op === 'events').length >= answers.length, waits);
  const command = new CommandCaseEvents({ command: setup.command, presenter: setup.presenter, clock });
  try {
    await command.execute({ case: '1042', follow: true, json: false, ...options });
  } catch (error) {
    if (!(error instanceof Interrupted)) {
      throw error;
    }
  }
  return { ...setup, waits };
}

async function events(answers: Record<string, Answer>, options: Partial<CommandCaseEventsOptions> = {}): Promise<CaseCommandSetup> {
  const setup = setupCaseCommand(answers);
  const clock: IWaitClock = { now: () => 0, sleep: async () => { throw new Error('Only --follow waits'); } };
  await new CommandCaseEvents({ command: setup.command, presenter: setup.presenter, clock }).execute({ case: '1042', follow: false, json: false, ...options });
  return setup;
}

const printed = ({ output }: CaseCommandSetup): readonly string[] =>
  output.flatMap(([method, input]) => (method === 'presentEvents' ? (input as PresentCaseEventsInput).events.map(({ id }) => id) : []));

const cursors = ({ requests }: CaseCommandSetup): readonly unknown[] => requests.filter(([, op]) => op === 'events').map(([, , members]) => members.cursor);

describe('walde case events', () => {
  it('prints the header, and then each page as it arrives', async () => {
    const pages = [page([eventOf('a'), eventOf('b')], { next: 'n1' }), page([eventOf('c')])];
    const setup = await events({ get: caseOf(), events: (_: unknown, before: number) => pages[before] });

    expect(setup.requests).toEqual([
      ['1042', 'get', {}],
      ['1042', 'events', { limit: 200, cursor: '' }],
      ['1042', 'events', { limit: 200, cursor: 'n1' }],
    ]);
    expect(setup.output).toEqual([
      ['presentTimeline', caseOf()],
      ['presentEvents', expect.objectContaining({ events: [eventOf('a'), eventOf('b')], previous: null })],
      ['presentEvents', expect.objectContaining({ events: [eventOf('c')], previous: eventOf('b') })],
    ]);
  });

  it('says that a channel has no events', async () => {
    const setup = await events({ get: caseOf(), events: page([]) }, { channel: 'worklog' });

    expect(setup.requests[1]).toEqual(['1042', 'events', { channel: 'worklog', limit: 200, cursor: '' }]);
    expect(setup.output).toEqual([['presentTimeline', caseOf()], ['presentNoEvents', 'worklog']]);
  });

  it('names the people whom events assign, asked for once', async () => {
    const giulia = { scope: 'walde', userId: 'u-giulia' } as const;
    const assigned = (id: string): WaldeCaseEvent => eventOf(id, { type: 'AssigneeSet', payload: { assignee: { kind: 'user', user: giulia } } });
    const pages = [page([eventOf('a')], { next: 'n1' }), page([assigned('b')], { next: 'n2' }), page([assigned('c')])];
    const setup = await events({ get: caseOf(), events: (_: unknown, before: number) => pages[before], people: { items: [{ user: giulia, name: 'Giulia Rossi' }] } });

    expect(setup.requests.map(([, op]) => op)).toEqual(['get', 'events', 'events', 'people', 'events']);
    expect((setup.output[2][1] as PresentCaseEventsInput).nameOf(giulia)).toBe('Giulia Rossi');
  });

  it('prints all events as one document, and nothing when a page of them fails', async () => {
    const pages = [page([eventOf('a')], { next: 'n1' }), page([eventOf('b')])];
    const setup = await events({ events: (_: unknown, before: number) => pages[before] }, { json: true });
    expect(setup.output).toEqual([['presentJson', { items: [eventOf('a'), eventOf('b')] }]]);

    const lost = new WaldeSystemError('Server error 500', undefined);
    const broken = setupCaseCommand({ events: (_: unknown, before: number) => (before === 0 ? pages[0] : lost) });
    const clock: IWaitClock = { now: () => 0, sleep: async () => undefined };
    await expect(new CommandCaseEvents({ ...broken, clock }).execute({ case: '1042', follow: false, json: true })).rejects.toBe(lost);
    expect(broken.output).toEqual([]);
  });

  it('refuses a channel that does not exist before it looks for the site', async () => {
    await expect(events({}, { channel: 'all' })).rejects.toThrow('--channel must be activity or worklog.');
  });
});

describe('walde case events --follow', () => {
  it('asks every three seconds from the last place, and prints a repeated event once', async () => {
    const setup = await follow([
      page([eventOf('a'), eventOf('b')], { follow: 'f1' }),
      page([eventOf('b')], { follow: 'f2' }),
      page([eventOf('b'), eventOf('c')], { follow: 'f3' }),
    ]);

    expect(cursors(setup)).toEqual(['', 'f1', 'f2']);
    expect(setup.waits).toEqual([3000, 3000]);
    expect(printed(setup)).toEqual(['a', 'b', 'c']);
  });

  it('prints an event that commits late when it arrives, after the one that is later', async () => {
    const early = eventOf('early', { at: '2026-12-27T09:13:59.000Z' });
    const late = eventOf('late', { at: '2026-12-27T09:14:00.000Z' });
    const setup = await follow([page([late]), page([early, late])]);

    expect(setup.output.slice(1)).toEqual([
      ['presentEvents', expect.objectContaining({ events: [late], previous: null })],
      ['presentEvents', expect.objectContaining({ events: [early], previous: late })],
    ]);
  });

  it('reads further pages at once', async () => {
    const setup = await follow([page([eventOf('a')], { next: 'n1', follow: 'f0' }), page([eventOf('b')], { follow: 'f1' }), page([eventOf('c')])]);

    expect(cursors(setup)).toEqual(['', 'n1', 'f1']);
    expect(setup.waits).toEqual([3000]);
  });

  it('prints one JSON document per event', async () => {
    const setup = await follow([page([eventOf('a')]), page([eventOf('a'), eventOf('b')])], { json: true });

    expect(setup.output).toEqual([['presentJsonLine', eventOf('a')], ['presentJsonLine', eventOf('b')]]);
  });

  it.each([
    ['a lost connection', new WaldeNetworkError('Request failed', undefined)],
    ['too many requests', new WaldeValidationError('Too Many Requests', { statusCode: 429 })],
    ['a failure of the platform', new WaldeSystemError('Server error 503', undefined, { statusCode: 503 })],
  ])('goes on after %s, and says so once', async (_, failure) => {
    const setup = await follow([page([eventOf('a')], { follow: 'f1' }), failure, failure, failure, failure, page([eventOf('b')], { follow: 'f2' }), failure, page([eventOf('c')])]);

    expect(cursors(setup)).toEqual(['', 'f1', 'f1', 'f1', 'f1', 'f1', 'f2', 'f2']);
    expect(setup.waits).toEqual([3000, 3000, 6000, 12000, 24000, 3000, 3000]);
    expect(printed(setup)).toEqual(['a', 'b', 'c']);
    expect(setup.output.filter(([method]) => method === 'presentConnectionLost')).toHaveLength(2);
  });

  it('ends with the fifth failure in a row', async () => {
    const failure = new WaldeNetworkError('Request failed', undefined);
    await expect(follow([page([eventOf('a')]), failure, failure, failure, failure, failure, page([])])).rejects.toBe(failure);
  });

  it('does not wait for a platform that it has not reached once', async () => {
    const failure = new WaldeNetworkError('Request failed', undefined);
    await expect(follow([failure, page([])])).rejects.toBe(failure);
  });

  it('ends at once with a refusal, such as for a case that has been deleted', async () => {
    const setup = await follow([page([eventOf('a')]), new WaldeCaseError('not-found', 'gone'), page([])]);

    expect(setup.output.at(-1)).toEqual(['presentFailure', { message: "No case #1042 on site 'site-1'.", hint: null }]);
    expect(setup.waits).toEqual([3000]);
  });
});
