import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import type { CaseAuthor, WaldeCaseEvent } from '@walde.ai/sdk';

import { describeCaseEvent } from '../describe-case-event';

/**
 * How an event reads here and on the page of a case in the hub. The hub
 * keeps the file beside its own test of it, and neither package imports the
 * other. A change of a line here is a question for the hub too.
 */
const EXAMPLES_FILE = '../../../../../../hub/src/framework/cases/__tests__/case-event-lines.json';

interface Examples {
  readonly names: Readonly<Record<string, string>>;
  readonly authors: Readonly<Record<string, CaseAuthor>>;
  readonly lines: readonly {
    readonly event: { readonly type: string; readonly payload: Readonly<Record<string, unknown>>; readonly author: string; readonly step?: string; readonly attempt?: number };
    readonly cli: string;
    readonly text?: string;
    /** What stands below the line here, and in the hub only when the line is open. */
    readonly cliText?: string;
  }[];
}

const { names, authors, lines } = JSON.parse(readFileSync(fileURLToPath(new URL(EXAMPLES_FILE, import.meta.url)), 'utf8')) as Examples;

describe('describeCaseEvent, with the examples of the page in the hub', () => {
  it.each(lines.map((example) => [example.cli, example] as const))('prints "%s"', (cli, { event, text = null, cliText = text }) => {
    const { type, payload, author, step = null, attempt = null } = event;
    const sent: WaldeCaseEvent = {
      ...{ id: 'e-1', type, payload, at: '2026-12-27T09:14:01.000Z', author: authors[author] },
      channel: 'activity',
      source: { executionId: 'run-1', step, iteration: step === null ? null : 0, attempt },
      retracted: 'text' in payload && payload.text === null,
    };

    expect(
      describeCaseEvent(sent, {
        nameOf: (user) => (user.scope === 'pool' ? `${user.pool}:${user.userId}` : names[user.userId]),
        timeZone: 'Europe/Rome',
      }),
    ).toEqual({ line: cli, text: cliText });
  });
});
