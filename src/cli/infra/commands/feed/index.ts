import { Command } from 'commander';

import { FileWorkspaceConfigRepo, LOCAL_DEV_SERVER_PORT, type CredentialsProvider } from '@walde.ai/sdk';

import { CommandFeedCreate } from '@/cli/domain/interactors/command-feed-create';
import { CommandFeedList } from '@/cli/domain/interactors/command-feed-list';
import { CommandFeedListen } from '@/cli/domain/interactors/command-feed-listen';
import { CommandFeedPublish } from '@/cli/domain/interactors/command-feed-publish';
import { type IProjectRepository, ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IFeedPresenter } from '@/cli/domain/ports/presenters/i-feed-presenter';
import { FeedPresenterJson } from '@/cli/infra/presenters/feed-presenter-json';
import { Runtime } from '@/cli/infra/runtime';
import { withCommonOptions } from '../common-options';

export type FeedCommandGroupDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  presenter: IFeedPresenter;
  projectRepository: IProjectRepository;
};

/** The options of the two commands that talk to the running `walde dev`. */
interface LocalOptions {
  params?: string;
  port: number;
  format: string;
}

function withLocalOptions(command: Command): Command {
  return command
    .option('--port <port>', `The port walde dev serves on (${LOCAL_DEV_SERVER_PORT})`, Number, LOCAL_DEV_SERVER_PORT)
    .option('--format <format>', 'Output format: text or json', 'text');
}

function collect(value: string, previous: string[]): string[] {
  return [...previous, value];
}

export function createFeedCommandGroup(deps: FeedCommandGroupDependencies): Command {
  const run = async (action: () => Promise<void>): Promise<void> => await new Runtime().run(action);
  const presenterFor = (format: string): IFeedPresenter => {
    if (format === 'json') {
      return new FeedPresenterJson();
    }
    if (format !== 'text') {
      throw new Error(`Unknown output format "${format}"; use text or json.`);
    }
    return deps.presenter;
  };

  const command = new Command('feed');
  command.description('Create, list and debug feeds, the live messages a site sends to its pages');

  command.addCommand(withCommonOptions(new Command('create')
    .description('Scaffold a new feed under dev/cloud/src/feeds')
    .requiredOption('--name <Name>', "The feed's PascalCase class name (e.g. OrderStatus)")
    .option('--public', 'Let everyone listen')
    .option('--pool <name>', 'Let the signed-in users of this user pool listen')
    .option('--param <name>', 'A text parameter of the feed; repeat for more', collect, [])
    .option('--target-path <path>', 'Project root path (defaults to the nearest workspace root)')
    .action(async (options: { name: string; public?: boolean; pool?: string; param: string[]; targetPath?: string }) => {
      await run(() => new CommandFeedCreate(deps.presenter).execute(options));
    })));

  command.addCommand(withCommonOptions(new Command('list')
    .description('List the feeds of a deployed site')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)')
    .action(async (options: { siteId?: string; target?: string }) => {
      await run(() => new CommandFeedList({
        credentialsProvider: deps.credentialsProvider,
        presenter: deps.presenter,
        workspaceConfigRepo: new FileWorkspaceConfigRepo(),
        resolveTarget: new ResolveTarget(deps.projectRepository),
        configLoader: deps.configLoader,
      }).execute(options));
    })));

  command.addCommand(withCommonOptions(withLocalOptions(new Command('listen')
    .description('Print the messages published to a feed of the running walde dev')
    .argument('<feed>', 'Feed name')
    .option('--params <json>', 'Listen to the one stream with these parameters, a JSON object'))
    .action(async (feed: string, options: LocalOptions) => {
      const stop = new AbortController();
      const onSignal = (): void => stop.abort();
      process.once('SIGINT', onSignal);
      process.once('SIGTERM', onSignal);
      try {
        await run(() => new CommandFeedListen(presenterFor(options.format)).execute({ feed, params: options.params, port: options.port, signal: stop.signal }));
      } finally {
        process.off('SIGINT', onSignal);
        process.off('SIGTERM', onSignal);
      }
    })));

  command.addCommand(withCommonOptions(withLocalOptions(new Command('publish')
    .description('Publish a message to a feed of the running walde dev')
    .argument('<feed>', 'Feed name')
    .option('--params <json>', 'The parameters of the stream, a JSON object')
    // Not a requiredOption on purpose: the interactor refuses a missing message with the sentence that says what it is.
    .option('--message <json>', 'The message, a JSON object (required)'))
    .action(async (feed: string, options: LocalOptions & { message?: string }) => {
      await run(() => new CommandFeedPublish(presenterFor(options.format)).execute({ feed, params: options.params, message: options.message, port: options.port }));
    })));

  return command;
}
