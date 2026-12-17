import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MakeWaldeAdmin, ok } from '@walde.ai/sdk';
import type { CredentialsProvider, ProjectWorkspaceConfig, S3ClientFactory, WaldeAdmin, WaldeAdminConfigData } from '@walde.ai/sdk';

import {
  CommandWorkspaceInit,
  DEFAULT_UI_BUILD_COMMAND,
  installFailedMessage,
} from '@/cli/domain/interactors/command-workspace-init';
import { UserError } from '@/cli/domain/exceptions';
import { Config } from '@/cli/domain/entities/Config';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IPackageInstaller } from '@/cli/domain/ports/out/package-installer';
import type { IWorkspacePresenter } from '@/cli/domain/ports/presenters/i-workspace-presenter';

/**
 * `walde init <project-id>` must leave a workspace that the getting-started
 * guide's `walde push` builds and deploys as-is: walde.json carries a build
 * command that installs the UI package before building it (the deploy
 * container's clone has no node_modules), and init itself installs dev/cloud
 * and dev/ui so `walde dev` works right away.
 */

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
}));

const SETTINGS: WaldeAdminConfigData = {
  endpoint: 'https://api.walde.test',
  wsEndpoint: 'wss://ws.walde.test',
  clientId: 'client-id',
  region: 'eu-central-1',
  userPoolId: 'eu-central-1_pool',
  s3ClientFactory: {} as S3ClientFactory,
};

let workspace: string;

/** What the shared prompt component throws for a skippable confirmation without a terminal. */
const NO_TERMINAL_REFUSAL =
  'Cannot ask "Initialize workspace with this configuration?" because no terminal is attached. ' +
  'Pass --confirm to proceed without the prompt.';

function makeHarness(options: { confirm?: boolean; installFails?: boolean; terminal?: boolean } = {}) {
  const events: string[] = [];
  const presenter: IWorkspacePresenter = {
    // The real presenter's confirmation carries `skipFlag: '--confirm'`, so the
    // prompt component refuses it when no terminal is attached.
    confirmInit: vi.fn(async () => {
      if (options.terminal === false) {
        throw new UserError(NO_TERMINAL_REFUSAL);
      }
      return options.confirm ?? true;
    }),
    requestBuildCommand: vi.fn(async (value: string) => value),
    requestWorkingDirectory: vi.fn(async (value: string) => value),
    requestDistFolder: vi.fn(async (value: string) => value),
    presentInitSummary: vi.fn(),
    presentInstallStart: vi.fn((p: string) => { events.push(`start ${p}`); }),
    presentInstallSuccess: vi.fn((p: string) => { events.push(`ok ${p}`); }),
    presentInstallFailure: vi.fn((p: string, message: string) => { events.push(`fail ${p}: ${message}`); }),
    presentInstallSkipped: vi.fn((paths: readonly string[]) => { events.push(`skipped ${paths.join(',')}`); }),
  };
  const install = vi.fn<IPackageInstaller['install']>(async () => {
    if (options.installFails) {
      throw new Error('npm ERR! network');
    }
  });

  // The SDK's workspace init writes the scaffold; stand in for it with the two
  // package.json files the installs look for.
  const workspaceInit = vi.fn((params: { targetPath: string; ui: unknown }) => ({
    resolve: async () => {
      for (const dir of ['dev/cloud', 'dev/ui']) {
        fs.mkdirSync(path.join(params.targetPath, dir), { recursive: true });
        fs.writeFileSync(path.join(params.targetPath, dir, 'package.json'), '{}');
      }
      return ok(undefined);
    },
  }));
  vi.mocked(MakeWaldeAdmin).mockReturnValue({ workspace: () => ({ init: workspaceInit }) } as unknown as WaldeAdmin);

  const loadConfig = { execute: vi.fn(async () => new Config(SETTINGS)) } as unknown as ILoadConfig;
  const command = new CommandWorkspaceInit(
    {} as CredentialsProvider,
    presenter,
    loadConfig,
    { install },
  );
  return { command, presenter, install, workspaceInit, events };
}

describe('CommandWorkspaceInit with a project id', () => {
  beforeEach(() => {
    vi.mocked(MakeWaldeAdmin).mockReset();
    workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-init-'));
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(workspace, { recursive: true, force: true });
  });

  it('writes walde.json with a UI build command that installs and builds, never null', async () => {
    const harness = makeHarness();

    await harness.command.execute({ targetPath: workspace, projectId: 'p1' });

    const written = JSON.parse(fs.readFileSync(path.join(workspace, 'walde.json'), 'utf8')) as {
      projectId: string;
      ui: { buildCommand: string | null; workingDirectory: string; distFolder: string };
    };
    expect(written.projectId).toBe('p1');
    expect(written.ui).toEqual({ buildCommand: 'npm install && npm run build', workingDirectory: './dev/ui', distFolder: 'dist' });
    expect(DEFAULT_UI_BUILD_COMMAND).toBe('npm install && npm run build');
    expect(harness.workspaceInit).toHaveBeenCalledWith(expect.objectContaining({
      ui: { buildCommand: DEFAULT_UI_BUILD_COMMAND, workingDirectory: './dev/ui', distFolder: 'dist' },
    }));
    const summary = vi.mocked(harness.presenter.presentInitSummary).mock.calls[0][0] as ProjectWorkspaceConfig;
    expect(summary.ui.buildCommand).toBe(DEFAULT_UI_BUILD_COMMAND);
  });

  it('installs dev/cloud, then dev/ui, after scaffolding', async () => {
    const harness = makeHarness();

    await harness.command.execute({ targetPath: workspace, projectId: 'p1' });

    expect(harness.install.mock.calls.map(([input]) => input.packageDirectory)).toEqual([
      path.join(workspace, 'dev/cloud'),
      path.join(workspace, 'dev/ui'),
    ]);
    expect(harness.events).toEqual(['start dev/cloud', 'ok dev/cloud', 'start dev/ui', 'ok dev/ui']);
  });

  it('keeps the scaffold, reports each failed install, and fails (exit 1) with the commands that finish it', async () => {
    const harness = makeHarness({ installFails: true });

    const caught = await harness.command.execute({ targetPath: workspace, projectId: 'p1' })
      .catch((error: unknown) => error);

    expect(caught).toBeInstanceOf(UserError);
    expect((caught as UserError).message).toBe(installFailedMessage(['dev/cloud', 'dev/ui']));
    expect((caught as UserError).message).toContain('cd dev/cloud && npm install');
    expect((caught as UserError).message).toContain('cd dev/ui && npm install');
    expect((caught as UserError).message).toContain('--skip-install');

    expect(fs.existsSync(path.join(workspace, 'walde.json'))).toBe(true);
    expect(harness.events).toEqual([
      'start dev/cloud', 'fail dev/cloud: npm ERR! network',
      'start dev/ui', 'fail dev/ui: npm ERR! network',
    ]);
  });

  it('installs nothing with skipInstall and names the packages to install by hand', async () => {
    const harness = makeHarness();

    await harness.command.execute({ targetPath: workspace, projectId: 'p1', skipInstall: true });

    expect(harness.install).not.toHaveBeenCalled();
    expect(harness.events).toEqual(['skipped dev/cloud,dev/ui']);
  });

  it('writes and installs nothing when the user declines the confirmation', async () => {
    const harness = makeHarness({ confirm: false });

    await harness.command.execute({ targetPath: workspace, projectId: 'p1' });

    expect(fs.existsSync(path.join(workspace, 'walde.json'))).toBe(false);
    expect(harness.workspaceInit).not.toHaveBeenCalled();
    expect(harness.install).not.toHaveBeenCalled();
  });

  it('refuses with a request for --confirm, before writing anything, when no terminal is attached', async () => {
    const harness = makeHarness({ terminal: false });

    const caught = await harness.command.execute({ targetPath: workspace, projectId: 'p1' })
      .catch((error: unknown) => error);

    expect(caught).toBeInstanceOf(UserError);
    expect((caught as UserError).message).toBe(NO_TERMINAL_REFUSAL);
    expect(harness.presenter.confirmInit).toHaveBeenCalledTimes(1);
    expect(fs.existsSync(path.join(workspace, 'walde.json'))).toBe(false);
    expect(harness.workspaceInit).not.toHaveBeenCalled();
    expect(harness.install).not.toHaveBeenCalled();
  });

  it('with --confirm, skips the prompt and initialises without a terminal', async () => {
    const harness = makeHarness({ terminal: false });

    await harness.command.execute({ targetPath: workspace, projectId: 'p1', confirm: true });

    expect(harness.presenter.confirmInit).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(workspace, 'walde.json'))).toBe(true);
    expect(harness.install).toHaveBeenCalledTimes(2);
  });
});

describe('CommandWorkspaceInit without a project id', () => {
  beforeEach(() => {
    vi.mocked(MakeWaldeAdmin).mockReset();
    workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-init-remote-'));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    fs.writeFileSync(path.join(workspace, 'walde.json'), JSON.stringify({ apiVersion: '2026-04-14', projectId: 'p2' }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(workspace, { recursive: true, force: true });
  });

  it('with --confirm, takes the default UI settings without prompting', async () => {
    const harness = makeHarness({ terminal: false });
    const call = vi.fn(() => ({ resolve: async () => ok({ state: 'ACTIVE' }) }));
    const workspaceInit = harness.workspaceInit;
    vi.mocked(MakeWaldeAdmin).mockReturnValue({
      workspace: () => ({ init: workspaceInit }),
      api: () => ({ call }),
    } as unknown as WaldeAdmin);

    await harness.command.execute({ targetPath: workspace, confirm: true, skipInstall: true });

    expect(harness.presenter.requestBuildCommand).not.toHaveBeenCalled();
    expect(harness.presenter.confirmInit).not.toHaveBeenCalled();
    expect(workspaceInit).toHaveBeenCalledWith(expect.objectContaining({
      projectId: 'p2',
      ui: { buildCommand: DEFAULT_UI_BUILD_COMMAND, workingDirectory: './dev/ui', distFolder: 'dist' },
    }));
  });
});
