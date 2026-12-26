import type { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MakeWaldeAdmin, SiteCaseFuture, SiteCasesFuture } from '@walde.ai/sdk';
import type { CaseAdminRepository, CaseParams, S3ClientFactory, WaldeAdmin, WaldeAdminConfigData } from '@walde.ai/sdk';

import { Config } from '@/cli/domain/entities/Config';
import { caseOf, eventOf, executionOf } from '@/cli/domain/interactors/case/__tests__/case-command-fakes';
import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';
import { createCaseCommandGroup } from '../index';

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
}));

const SETTINGS: WaldeAdminConfigData = {
  endpoint: 'https://api.gamma.walde.ai', wsEndpoint: 'wss://ws', clientId: 'c', region: 'eu-central-1', userPoolId: 'p', s3ClientFactory: {} as S3ClientFactory,
};

const NOTHING_MORE = { items: [], nextCursor: '', followCursor: '' };

const ANSWERS: Readonly<Record<string, unknown>> = {
  get: caseOf(),
  execution: executionOf(),
  attempts: NOTHING_MORE,
  events: NOTHING_MORE,
  files: { items: [] },
  'open-file': { file: { id: 'f1' }, target: { url: 'https://storage', expiresAt: '' } },
  comment: eventOf('e1'),
  edit: caseOf(),
  'set-status': caseOf(),
  take: caseOf(),
  resolve: caseOf(),
  reopen: caseOf(),
  delete: caseOf(),
  'delete-customer': { id: 'd-1' },
  'customer-deletion': { id: 'd-1', state: 'running', found: 0, deleted: 0, requestedAt: '2026-12-27T10:20:00.000Z', completedAt: null },
  pause: caseOf(),
  resume: caseOf(),
  cancel: caseOf(),
  restore: caseOf(),
  move: caseOf(),
  'start-execution': { executionId: 'run-2', repeated: false, case: caseOf() },
};

type Request = readonly [siteId: string, named: string | null, op: string, members: unknown];

let listed: unknown;
let requests: Request[];
let transfers: unknown[];
let printed: unknown[][];

/** The admin client over a repository that records what a command asks for. */
function adminClient(): WaldeAdmin {
  const repository: CaseAdminRepository = {
    onSite: async (siteId, op, members) => { requests.push([siteId, null, op, members]); return (op === 'list' ? listed : ANSWERS[op]) as never; },
    onCase: async ({ siteId, case: named }, op, members) => { requests.push([siteId, named, op, members]); return ANSWERS[op] as never; },
  };
  const transfer = { execute: async (input: unknown): Promise<never> => { transfers.push(input); return { id: 'f1' } as never; } };
  const site = ({ id }: { readonly id: string }): unknown => ({
    cases: () => new SiteCasesFuture(repository, id),
    case: (params: CaseParams) => new SiteCaseFuture({
      repository, attachFile: transfer, downloadFile: transfer, address: { siteId: id, case: 'id' in params ? params.id : String(params.reference) },
    }),
  });
  return { site } as unknown as WaldeAdmin;
}

function group(): Command {
  const presenter = new Proxy({}, { get: (_, method) => (...received: unknown[]) => { printed.push([method, ...received]); } }) as ICasePresenter;
  return createCaseCommandGroup({
    credentialsProvider: {} as never,
    configLoader: { execute: async () => new Config(SETTINGS) } as never,
    projectRepository: {} as never,
    presenter,
    clock: { now: () => 0, sleep: async () => undefined },
  });
}

const walde = async (...args: string[]): Promise<void> => { await group().parseAsync([...args, '--site-id', 'site-1'], { from: 'user' }); };

beforeEach(() => {
  listed = NOTHING_MORE;
  requests = [];
  transfers = [];
  printed = [];
  vi.mocked(MakeWaldeAdmin).mockReturnValue(adminClient());
});

afterEach(() => { vi.mocked(MakeWaldeAdmin).mockReset(); vi.restoreAllMocks(); });

describe('walde case', () => {
  it('registers its commands, each with the options of the site and the stage', () => {
    const leaves = (command: Command, path: readonly string[]): readonly (readonly [string, Command])[] => (command.commands.length === 0
      ? [[path.join(' '), command] as const]
      : command.commands.flatMap((inner) => leaves(inner, [...path, inner.name()])));
    const commands = leaves(group(), []);

    expect(commands.map(([name]) => name)).toEqual([
      'list', 'show', 'events', 'step', 'comment add', 'set', 'take', 'resolve', 'reopen', 'delete', 'delete-customer', 'start', 'pause', 'resume', 'cancel', 'restore', 'move', 'file list', 'file get', 'file add',
    ]);
    commands.forEach(([, command]) => {
      expect(command.options.map(({ long }) => long)).toEqual(expect.arrayContaining(['--site-id', '--target', '--stage']));
    });
  });

  it.each<[string[], Request]>([
    [
      ['list', '--status', 'open', '--status', 'pending', '--category', 'orders', '--tag', 'a=1', '--tag', 'b=2', '--workflow', 'w', '--assignee', 'me', '--limit', '7', '--cursor', 'c'],
      ['site-1', null, 'list', { status: ['open', 'pending'], category: 'orders', tags: { a: '1', b: '2' }, workflow: 'w', assignee: 'me', limit: 7, cursor: 'c' }],
    ],
    [['show', '#1042', '--json'], ['site-1', '1042', 'get', {}]],
    [['events', '1042', '--json', '--channel', 'worklog'], ['site-1', '1042', 'events', { channel: 'worklog', limit: 200, cursor: '' }]],
    [['step', '1042', 'classify', '--run', 'r1', '--attempt', '2', '--json'], ['site-1', '1042', 'execution', { executionId: 'r1' }]],
    [['comment', 'add', '1042', 'Refund', '--kind', 'decision'], ['site-1', '1042', 'comment', { text: 'Refund', kind: 'decision' }]],
    [['set', '1042', '--status', 'pending', '--reason', 'why'], ['site-1', '1042', 'set-status', { status: 'pending', reason: 'why' }]],
    [
      ['set', '1042', '--title', 't', '--category', 'c', '--tag', 'a=1', '--tag', 'b=2'],
      ['site-1', '1042', 'edit', { changes: [{ kind: 'title', title: 't' }, { kind: 'category', category: 'c' }, { kind: 'set-tag', key: 'a', value: '1' }, { kind: 'set-tag', key: 'b', value: '2' }] }],
    ],
    [['take', '1042'], ['site-1', '1042', 'take', {}]],
    [['resolve', '1042', '--resolution', 'completed', '--note', 'done'], ['site-1', '1042', 'resolve', { resolution: 'completed', note: 'done', activeExecutionId: null }]],
    [['reopen', '1042', '--reason', 'why'], ['site-1', '1042', 'reopen', { reason: 'why' }]],
    [['delete', '1042', '--confirm'], ['site-1', '1042', 'delete', {}]],
    [['delete-customer', '--status', 'd-1'], ['site-1', null, 'customer-deletion', { id: 'd-1' }]],
    [['start', '1042', '--workflow', 'refund', '--state', '{"order":7731}', '--request-id', 'r-1', '--json'], ['site-1', '1042', 'start-execution', { workflow: 'refund', state: { order: 7731 }, requestId: 'r-1' }]],
    [['file', 'list', '1042', '--json'], ['site-1', '1042', 'files', {}]],
    [['file', 'get', '1042', 'f1'], ['site-1', '1042', 'open-file', { fileId: 'f1' }]],
    [['pause', '1042', '--reason', 'why'], ['site-1', '1042', 'pause', { executionId: executionOf().id, reason: 'why' }]],
    [['resume', '1042'], ['site-1', '1042', 'resume', {}]],
    [['cancel', '1042', '--confirm'], ['site-1', '1042', 'cancel', { executionId: executionOf().id }]],
    [['restore', '1042', 'classify', '--attempt', '2', '--confirm'], ['site-1', '1042', 'attempts', { step: 'classify', limit: 200, cursor: '', executionId: executionOf().id }]],
    [['move', '1042', '--resume', '--confirm'], ['site-1', '1042', 'move', { executionId: executionOf().id, latestSeq: executionOf().latestSeq, resume: true }]],
  ])('%j asks the platform', async (args, request) => {
    await walde(...args);
    expect(requests).toContainEqual(request);
  });

  it.each<[string[], unknown]>([
    [['anna@example.com'], { external: 'anna@example.com' }],
    [['--user', 'customers:u-1'], { scope: 'pool', pool: 'customers', userId: 'u-1' }],
  ])('delete-customer %j counts the cases of the customer, and asks for their deletion', async (named, requester) => {
    listed = { ...NOTHING_MORE, items: [caseOf()] };
    await walde('delete-customer', ...named, '--confirm');
    expect(requests).toEqual([
      ['site-1', null, 'list', expect.objectContaining({ requester })],
      ['site-1', null, 'delete-customer', { requester }],
    ]);
  });

  it('hands files to the transfer', async () => {
    await walde('file', 'get', '1042', 'f1', '--out', './a.pdf');
    await walde('file', 'add', '1042', './notes', '--content-type', 'text/plain');
    const address = { siteId: 'site-1', case: '1042' };
    expect(transfers).toEqual([
      { address, fileId: 'f1', destPath: './a.pdf' },
      { address, source: { path: './notes', contentType: 'text/plain' } },
    ]);
  });

  it('takes a comment that starts with a dash after --', async () => {
    await group().parseAsync(['comment', 'add', '1042', '--site-id', 'site-1', '--', '--resolved by phone'], { from: 'user' });
    expect(requests).toEqual([['site-1', '1042', 'comment', { text: '--resolved by phone', kind: 'note' }]]);
  });

  it('puts the stage of any level into the command for more cases', async () => {
    vi.mocked(MakeWaldeAdmin).mockReturnValue({ site: () => ({ cases: () => new SiteCasesFuture({
      onSite: async () => ({ items: [caseOf()], nextCursor: 'c1' }) as never,
      onCase: async () => { throw new Error('unused'); },
    }, 'site-1') }) } as unknown as WaldeAdmin);
    await walde('list', '--limit', '1', '--stage', 'gamma');
    expect(printed).toEqual([['presentCases', expect.objectContaining({ nextCommand: 'walde case list --limit 1 --site-id site-1 --stage gamma --cursor c1' })]]);
  });

  it('lets every command but the deletion of a customer act on the cases of walde dev', () => {
    const leavesOf = (command: Command): readonly Command[] => (command.commands.length === 0 ? [command] : command.commands.flatMap(leavesOf));
    const isLocal = (leaf: Command): boolean => ['--local', '--target-path', '--port'].every((name) => leaf.options.some(({ long }) => long === name));
    const leaves = leavesOf(group());

    expect(leaves).toHaveLength(20);
    expect(leaves.filter((leaf) => !isLocal(leaf)).map((leaf) => leaf.name())).toEqual(['delete-customer']);
  });

  it.each([
    [['resolve', '1042'], "required option '--resolution <resolution>' not specified"],
    [['reopen', '1042'], "required option '--reason <text>' not specified"],
    [['show'], "missing required argument 'case'"],
    [['list', '--nearby'], "unknown option '--nearby'"],
    [['list', '--local', '--port', 'x'], 'A port is a number from 1 to 65535.'],
    [['start', '1042'], "required option '--workflow <name>' not specified"],
    [['begin', '1042'], "unknown command 'begin'"],
  ])('%j gives the message of Commander', async (args, message) => {
    const exits = vi.spyOn(process, 'exit').mockImplementation((() => { throw new Error('exit'); }) as never);
    const errors: string[] = [];
    vi.spyOn(process.stderr, 'write').mockImplementation((text) => errors.push(String(text)) > 0);
    await expect(group().parseAsync(args, { from: 'user' })).rejects.toThrow('exit');
    expect(errors.join('')).toContain(message);
    expect(exits).toHaveBeenCalledWith(1);
  });
});
