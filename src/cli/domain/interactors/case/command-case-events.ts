import type { CaseChannel, SiteCaseFuture, WaldeCaseEvent, WaldeCaseEventPage } from '@walde.ai/sdk';

import { canSucceedLater } from '@/cli/domain/entities/case/can-succeed-later';
import { CASE_FOLLOW_INTERVAL_MS, CASE_FOLLOW_MAX_FAILURES, CASE_RECORDS_PER_REQUEST } from '@/cli/domain/entities/case/case-command-limits';
import { parseChannelOption } from '@/cli/domain/entities/case/case-options';
import type { IWaitClock } from '@/cli/domain/ports/out/wait-clock';
import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';

import { answerOf, type CaseCommand, type OneCaseOptions } from './case-command';
import { usersOfEvent } from './case-people';
import { CaseUserNames } from './case-user-names';

export interface CommandCaseEventsOptions extends OneCaseOptions {
  readonly channel?: string;
  readonly follow: boolean;
  readonly json: boolean;
}

export interface CommandCaseEventsDependencies {
  readonly command: CaseCommand;
  readonly presenter: ICasePresenter;
  readonly clock: IWaitClock;
}

type EventsReader = (cursor: string) => Promise<WaldeCaseEventPage>;

/** `walde case events`: the log of a case, the oldest event first, and with `--follow` whatever is added to it. */
export class CommandCaseEvents {
  constructor(private readonly dependencies: CommandCaseEventsDependencies) {}

  async execute(options: CommandCaseEventsOptions): Promise<void> {
    const { command, presenter } = this.dependencies;
    const channel = options.channel === undefined ? null : parseChannelOption(options.channel);
    await command.onCase(options, async ({ chain, target }) => {
      const read: EventsReader = (cursor) => answerOf(chain.events({ ...(channel === null ? {} : { channel }), limit: CASE_RECORDS_PER_REQUEST, cursor }));
      if (options.json) {
        await this.printJson(read, options.follow);
        return;
      }
      await this.printTimeline({ read, chain, channel, follow: options.follow, names: new CaseUserNames(target.cases()) });
    });
  }

  /** One document is printed only once it is whole, so a failure in the middle leaves no half of it. */
  private async printJson(read: EventsReader, follow: boolean): Promise<void> {
    const { presenter } = this.dependencies;
    if (follow) {
      for await (const events of this.follow(read)) {
        events.forEach((event) => presenter.presentJsonLine(event));
      }
      return;
    }
    const items: WaldeCaseEvent[] = [];
    for await (const { items: events } of pagesOf(read, '')) {
      items.push(...events);
    }
    presenter.presentJson({ items });
  }

  private async printTimeline({ read, chain, channel, follow, names }: {
    readonly read: EventsReader;
    readonly chain: SiteCaseFuture;
    readonly channel: CaseChannel | null;
    readonly follow: boolean;
    readonly names: CaseUserNames;
  }): Promise<void> {
    const { presenter } = this.dependencies;
    presenter.presentTimeline(await answerOf(chain.get()));
    let previous: WaldeCaseEvent | null = null;
    const print = async (events: readonly WaldeCaseEvent[]): Promise<void> => {
      if (events.length > 0) {
        presenter.presentEvents({ events, previous, nameOf: await names.of(events.flatMap(usersOfEvent)) });
        previous = events[events.length - 1];
      }
    };
    if (follow) {
      for await (const events of this.follow(read)) {
        await print(events);
      }
      return;
    }
    for await (const { items } of pagesOf(read, '')) {
      await print(items);
    }
    if (previous === null) {
      presenter.presentNoEvents(channel);
    }
  }

  /**
   * The log, and then every few seconds what is new in it, for ever. The
   * platform repeats the events of the last minute, because one can become
   * visible after a slightly later one, so those that were seen are dropped.
   */
  private async *follow(read: EventsReader): AsyncGenerator<readonly WaldeCaseEvent[]> {
    const { clock } = this.dependencies;
    const seen = new Set<string>();
    let cursor = '';
    let reader = read;
    for (;;) {
      for await (const { items, followCursor } of pagesOf(reader, cursor)) {
        const added = items.filter(({ id }) => !seen.has(id));
        added.forEach(({ id }) => seen.add(id));
        yield added;
        cursor = followCursor;
      }
      // What was never reached has not been lost, so only the requests after the first round are tried again.
      reader = (next) => this.patiently(() => read(next));
      await clock.sleep(CASE_FOLLOW_INTERVAL_MS);
    }
  }

  /** Tries a request again that can succeed later, after 3, 6, 12 and 24 seconds. */
  private async patiently<T>(request: () => Promise<T>): Promise<T> {
    const { clock, presenter } = this.dependencies;
    for (let failures = 1; ; failures += 1) {
      try {
        return await request();
      } catch (error) {
        if (failures === CASE_FOLLOW_MAX_FAILURES || !canSucceedLater(error)) {
          throw error;
        }
        if (failures === 1) {
          presenter.presentConnectionLost();
        }
        await clock.sleep(CASE_FOLLOW_INTERVAL_MS * 2 ** (failures - 1));
      }
    }
  }
}

async function* pagesOf(read: EventsReader, start: string): AsyncGenerator<WaldeCaseEventPage> {
  let cursor = start;
  do {
    const page = await read(cursor);
    yield page;
    cursor = page.nextCursor;
  } while (cursor !== '');
}
