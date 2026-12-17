import { CredentialsProvider, WorkspaceConfigRepo } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import {
  readSiteEnvironmentOrThrow,
  resolveEnvCommandContext,
  undeclaredEntryError,
  waitForEnvReadyOrThrow,
} from '@/cli/domain/interactors/env-command-context';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IEnvPresenter } from '@/cli/domain/ports/presenters/i-env-presenter';

export interface CommandEnvSetOptions {
  name: string;
  value?: string;
  fromStdin?: boolean;
  siteId?: string;
  target?: string;
  wait?: number;
}

export interface StdinReader {
  isTTY(): boolean;
  readAll(): Promise<string>;
}

export const defaultStdinReader: StdinReader = {
  isTTY: () => Boolean(process.stdin.isTTY),
  readAll: async () => {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
  },
};

export function stripSingleTrailingNewline(raw: string): string {
  if (raw.endsWith('\r\n')) {
    return raw.slice(0, -2);
  }
  if (raw.endsWith('\n')) {
    return raw.slice(0, -1);
  }
  return raw;
}

export class CommandEnvSet {
  private readonly stdinReader: StdinReader;

  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig,
    private readonly presenter: IEnvPresenter,
    stdinReader?: StdinReader,
  ) {
    this.stdinReader = stdinReader ?? defaultStdinReader;
  }

  async execute(options: CommandEnvSetOptions): Promise<void> {
    if (options.fromStdin && options.value !== undefined) {
      throw new UserError('Pass either VALUE or --from-stdin, not both.');
    }

    const { siteId, walde } = await resolveEnvCommandContext({
      credentialsProvider: this.credentialsProvider,
      workspaceConfigRepo: this.workspaceConfigRepo,
      resolveTarget: this.resolveTarget,
      configLoader: this.configLoader,
      siteId: options.siteId,
      target: options.target,
    });

    const environment = await readSiteEnvironmentOrThrow(walde, siteId);
    const entry = environment.entries.find((item) => item.name === options.name);
    if (entry === undefined) {
      throw undeclaredEntryError(options.name);
    }

    let resolvedValue: string;

    if (entry.kind === 'secret') {
      if (options.value !== undefined) {
        throw new UserError(
          `${options.name} is a secret and cannot be passed as a command-line argument (it would reach shell history and logs). ` +
            `Run "walde env set ${options.name}" for an interactive hidden prompt, or pass --from-stdin.`,
        );
      }
      if (options.fromStdin) {
        resolvedValue = stripSingleTrailingNewline(await this.stdinReader.readAll());
      } else {
        if (!this.stdinReader.isTTY()) {
          throw new UserError(
            `Cannot open a hidden prompt without an interactive terminal. Pipe the value with: walde env set ${options.name} --from-stdin`,
          );
        }
        resolvedValue = await this.presenter.promptSecretValue(options.name);
      }
    } else {
      if (options.fromStdin) {
        resolvedValue = stripSingleTrailingNewline(await this.stdinReader.readAll());
      } else if (options.value !== undefined) {
        resolvedValue = options.value;
      } else {
        throw new UserError(
          `A value is required for variable ${options.name}. Run: walde env set ${options.name} <VALUE> (or use --from-stdin).`,
        );
      }
    }

    if (resolvedValue.length === 0) {
      throw new UserError(`Value for ${options.name} must not be empty.`);
    }

    const envFuture = walde.site({ id: siteId }).environment();
    const saveResult =
      entry.kind === 'secret'
        ? await envFuture.secret(options.name).set({ value: resolvedValue }).resolve()
        : await envFuture.variable(options.name).set({ value: resolvedValue }).resolve();

    if (saveResult.isErr()) {
      throw new UserError(saveResult.unwrapErr());
    }

    this.presenter.presentSaved(entry.kind, options.name);

    if (options.wait !== undefined) {
      await waitForEnvReadyOrThrow(walde, siteId, options.wait);
      this.presenter.presentApplied();
    }
  }
}
