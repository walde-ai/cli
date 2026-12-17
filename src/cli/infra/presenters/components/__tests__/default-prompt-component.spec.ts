import { PassThrough } from 'stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UserError } from '@/cli/domain/exceptions';
import { AuthPresenterV1 } from '@/cli/infra/presenters/auth-presenter-v1';
import { DefaultPromptComponent } from '@/cli/infra/presenters/components/default-prompt-component';
import { PipedStdinLines, type IPipedLines } from '@/cli/infra/presenters/components/piped-stdin-lines';
import { DefaultPresenterConfig } from '@/cli/infra/presenters/default-presenter-config';
import { EnvPresenterV1 } from '@/cli/infra/presenters/env-presenter-v1';
import { ProjectPresenterV1 } from '@/cli/infra/presenters/project-presenter-v1';
import { SitePresenterV1 } from '@/cli/infra/presenters/site-presenter-v1';
import { StorePresenterV1 } from '@/cli/infra/presenters/store-presenter-v1';
import { UserPresenterV1 } from '@/cli/infra/presenters/user-presenter-v1';
import { WorkspacePresenterV1 } from '@/cli/infra/presenters/workspace-presenter-v1';

const spinner = { start: vi.fn(), stop: vi.fn(), succeed: vi.fn(), fail: vi.fn() };

/** Piped stdin holding the given lines, then ended. */
function piped(...lines: string[]): () => IPipedLines {
  const queue = [...lines];
  const reader: IPipedLines = { nextLine: async () => queue.shift() };
  return () => reader;
}

const closedStdin = (): DefaultPromptComponent => new DefaultPromptComponent(() => false, piped());

describe('DefaultPromptComponent without a terminal', () => {
  beforeEach(() => {
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('refuses a skippable confirmation with a UserError naming the flag, without reading stdin', async () => {
    const nextLine = vi.fn();
    const answer = new DefaultPromptComponent(() => false, () => ({ nextLine })).confirm('Delete it?', false, { skipFlag: '--confirm' });
    await expect(answer).rejects.toBeInstanceOf(UserError);
    await expect(answer).rejects.toThrow(
      'Cannot ask "Delete it?" because no terminal is attached. Pass --confirm to proceed without the prompt.',
    );
    expect(nextLine).not.toHaveBeenCalled();
  });

  it('refuses a skippable text prompt with a UserError naming the flag, without reading stdin', async () => {
    const nextLine = vi.fn();
    const answer = new DefaultPromptComponent(() => false, () => ({ nextLine })).text('Type the environment name to confirm', { skipFlag: '--yes' });
    await expect(answer).rejects.toThrow(
      'Cannot ask "Type the environment name to confirm" because no terminal is attached. Pass --yes to proceed without the prompt.',
    );
    expect(nextLine).not.toHaveBeenCalled();
  });

  it('refuses the store, user and env delete confirmations instead of crashing in readline', async () => {
    await expect(
      new StorePresenterV1(closedStdin()).requestDeleteConfirmation({ storeName: 'notes', keyValue: 'k1' }),
    ).rejects.toThrow(/Pass --confirm/);
    await expect(
      new UserPresenterV1(closedStdin()).confirmDelete({ user: 'ada@example.com', pool: 'members' }),
    ).rejects.toThrow(/Pass --confirm/);
    await expect(new EnvPresenterV1(closedStdin()).confirmDelete('API_KEY')).rejects.toThrow(/Pass --confirm/);
  });

  it('refuses the walde init confirmation and UI prompts with a UserError naming --confirm', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const presenter = new WorkspacePresenterV1(closedStdin(), DefaultPresenterConfig);
    const answer = presenter.confirmInit('/tmp/workspace');
    await expect(answer).rejects.toBeInstanceOf(UserError);
    await expect(answer).rejects.toThrow(
      'Cannot ask "Initialize workspace with this configuration?" because no terminal is attached. Pass --confirm to proceed without the prompt.',
    );
    await expect(presenter.requestBuildCommand('npm run build')).rejects.toThrow(/Pass --confirm instead/);
  });

  it('reads text, password and plain confirmations from piped lines in order', async () => {
    const prompt = new DefaultPromptComponent(() => false, piped('ada@example.com', 'secret', 'y', ''));
    await expect(prompt.text('Username:')).resolves.toBe('ada@example.com');
    await expect(prompt.password('Password:')).resolves.toBe('secret');
    await expect(prompt.confirm('Go on?', false)).resolves.toBe(true);
    await expect(prompt.confirm('Initialize?', true)).resolves.toBe(true);
  });

  it('fails with the flag to pass once stdin holds no answer, instead of crashing', async () => {
    await expect(new AuthPresenterV1(spinner, closedStdin(), DefaultPresenterConfig).requestUser()).rejects.toThrow(
      'Cannot ask "Username:": no terminal is attached and stdin holds no answer. Pass --user <email> instead, or run the command in a terminal.',
    );
    await expect(new AuthPresenterV1(spinner, closedStdin(), DefaultPresenterConfig).requestPassword()).rejects.toThrow(
      /Pipe the answer on stdin, or run the command in a terminal/,
    );
    await expect(closedStdin().confirm('Go on?', true)).rejects.toBeInstanceOf(UserError);
  });

  it('never reads a choice list from stdin, naming the flags that select instead', async () => {
    const sites = [{ id: 's1', name: 'One' }] as never;
    const prompt = new DefaultPromptComponent(() => false, piped('s1'));
    await expect(new SitePresenterV1(spinner, prompt, DefaultPresenterConfig).requestSiteSelection(sites)).rejects.toThrow(
      /Pass --id <siteId> or --name <name> instead/,
    );
    await expect(new ProjectPresenterV1(spinner, prompt, DefaultPresenterConfig).requestSiteSelection(sites)).rejects.toThrow(
      /Pass --site-id <siteId> or --create-site <name> instead/,
    );
  });
});

describe('PipedStdinLines', () => {
  it('splits piped input into lines across reads and reports the end of stdin', async () => {
    const stdin = new PassThrough() as unknown as NodeJS.ReadStream;
    const lines = new PipedStdinLines(stdin);
    (stdin as unknown as PassThrough).write('first\r\nsec');
    const first = await lines.nextLine();
    (stdin as unknown as PassThrough).end('ond\nlast');

    expect(first).toBe('first');
    await expect(lines.nextLine()).resolves.toBe('second');
    await expect(lines.nextLine()).resolves.toBe('last');
    await expect(lines.nextLine()).resolves.toBeUndefined();
  });

  it('reports a stdin another reader already consumed as no answer, instead of waiting for an end that already passed', async () => {
    const stdin = new PassThrough();
    stdin.end('pw\n');
    for await (const _chunk of stdin) {
      // consumed, as --password-stdin does
    }
    await expect(new PipedStdinLines(stdin as unknown as NodeJS.ReadStream).nextLine()).resolves.toBeUndefined();
  });

  it('reports a closed, empty stdin as no answer', async () => {
    const stdin = new PassThrough() as unknown as NodeJS.ReadStream;
    (stdin as unknown as PassThrough).end();
    await expect(new PipedStdinLines(stdin).nextLine()).resolves.toBeUndefined();
  });
});
