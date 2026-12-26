import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  MakeWaldeAdmin,
  WaldeWorkflowError,
  err,
  ok,
  type CredentialsProvider,
  type S3ClientFactory,
  type StartedExecution,
  type WaldeAdmin,
  type WorkspaceConfigRepo,
} from '@walde.ai/sdk';

import { Config } from '@/cli/domain/entities/Config';
import { UserError } from '@/cli/domain/exceptions';
import { CommandWorkflowStart, type CommandWorkflowStartOptions } from '@/cli/domain/interactors/command-workflow-start';
import type { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import type { IWorkflowPresenter } from '@/cli/domain/ports/presenters/i-workflow-presenter';

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
}));

const STARTED = { executionId: 'run-1', repeated: false, case: { id: 'case-1', reference: 1042 } } as unknown as StartedExecution;

describe('CommandWorkflowStart', () => {
  let folder: string;
  /** What the chain was called with, by site. */
  let starts: { readonly siteId: string; readonly params: unknown }[];
  let answer: unknown;
  let presenter: { readonly [Member in keyof IWorkflowPresenter]: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-workflow-start-'));
    starts = [];
    answer = ok(STARTED);
    presenter = { presentStarted: vi.fn(), presentSkipped: vi.fn(), presentAnswered: vi.fn(), presentError: vi.fn() };
    vi.mocked(MakeWaldeAdmin).mockReturnValue({
      site: ({ id }: { id: string }) => ({
        cases: () => ({
          startExecution: (params: unknown) => {
            starts.push({ siteId: id, params });
            return { resolve: async () => answer };
          },
        }),
      }),
    } as unknown as WaldeAdmin);
  });

  afterEach(() => {
    fs.rmSync(folder, { recursive: true, force: true });
  });

  function run(options: CommandWorkflowStartOptions): Promise<void> {
    const settings = { endpoint: 'https://api.walde.test', wsEndpoint: 'wss://ws.walde.test', clientId: 'client-id', region: 'eu-central-1', userPoolId: 'pool', s3ClientFactory: {} as S3ClientFactory };
    return new CommandWorkflowStart({
      credentialsProvider: {} as CredentialsProvider,
      presenter,
      workspaceConfigRepo: { findWorkspace: async () => null } as unknown as WorkspaceConfigRepo,
      resolveTarget: { execute: async ({ siteIdOption }: { siteIdOption: string }) => ({ siteId: siteIdOption, source: 'site-id' }) } as unknown as ResolveTarget,
      configLoader: { execute: async () => new Config(settings) },
      localTargets: { resolve: async () => { throw new Error('The command is not local'); } },
    }).execute(options);
  }

  it('starts a run with an empty state, and sends nothing that was not given', async () => {
    await run({ workflow: 'triage', siteId: 'site-1' });

    expect(starts).toEqual([{ siteId: 'site-1', params: { workflow: 'triage', state: {} } }]);
    expect(presenter.presentStarted).toHaveBeenCalledWith({ workflow: 'triage', started: STARTED, json: false });
  });

  it('sends the state of a file and the members of the case', async () => {
    const stateFile = path.join(folder, 'request.json');
    fs.writeFileSync(stateFile, '{"message":"Hi"}');
    await run({ workflow: 'triage', siteId: 'site-1', stateFile, intent: 'Damaged parcel', title: 'Parcel', requester: 'anna@example.com', requestId: 'order-7', json: true });

    expect(starts.map(({ params }) => params)).toEqual([{
      workflow: 'triage', state: { message: 'Hi' }, intent: 'Damaged parcel', title: 'Parcel', requester: { external: 'anna@example.com' }, requestId: 'order-7',
    }]);
    expect(presenter.presentStarted).toHaveBeenCalledWith({ workflow: 'triage', started: STARTED, json: true });
  });

  it.each<[string, Partial<CommandWorkflowStartOptions>, RegExp]>([
    ['both options', { state: '{}', stateFile: 'request.json' }, /not with both/],
    ['no JSON', { state: '{message}' }, /--state does not hold valid JSON/],
    ['a list', { state: '[]' }, /--state must hold a JSON object/],
    ['null', { state: 'null' }, /--state must hold a JSON object/],
    ['a file that is not there', { stateFile: '/nowhere/request.json' }, /Could not read the state file '\/nowhere\/request.json'/],
  ])('refuses a state from %s before any request', async (_case, options, message) => {
    const refused = run({ workflow: 'triage', siteId: 'site-1', ...options });
    await expect(refused).rejects.toBeInstanceOf(UserError);
    await expect(refused).rejects.toThrow(message);
    expect(starts).toEqual([]);
  });

  it('presents a refusal as the platform worded it', async () => {
    answer = err(new WaldeWorkflowError('not-found', 'This site has no workflow "triage".'));
    await run({ workflow: 'triage', siteId: 'site-1' });

    expect(presenter.presentError).toHaveBeenCalledWith('This site has no workflow "triage".');
    expect(presenter.presentStarted).not.toHaveBeenCalled();
  });
});
