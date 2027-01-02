import { Command } from 'commander';

import { CredentialsProvider, FileWorkspaceConfigRepo, LOCAL_DEV_SERVER_PORT, WaldeError } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { CommandWhatsApp, DEFAULT_WHATSAPP_IDENTIFIER } from '@/cli/domain/interactors/whatsapp/command-whatsapp';
import { CommandWhatsAppReceive } from '@/cli/domain/interactors/whatsapp/command-whatsapp-receive';
import { CommandWhatsAppTemplateCreate } from '@/cli/domain/interactors/whatsapp/command-whatsapp-template-create';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IWhatsAppPresenter } from '@/cli/domain/ports/presenters/i-whatsapp-presenter';
import { withCommonOptions } from '@/cli/infra/commands/common-options';
import { PresenterFactory } from '@/cli/infra/presenters/presenter-factory';
import { Runtime } from '@/cli/infra/runtime';

export type WhatsAppCommandGroupDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
};

const PROJECT_OPTION = ['--project <projectId>', 'Project identifier (default: the walde.json workspace)'] as const;
const IDENTIFIER_OPTION = ['--identifier <identifier>', 'The name your code picks the number by', DEFAULT_WHATSAPP_IDENTIFIER] as const;

/**
 * Creates the `whatsapp` command group: which of your own WhatsApp numbers
 * the stages of a project use, the templates of the project, and the messages
 * of a customer for the running `walde dev` (spec issues/2026-12-23-whatsapp-connector).
 *
 *   - `whatsapp status`   — the numbers of each stage
 *   - `whatsapp use`      — give a stage a number
 *   - `whatsapp release`  — take a number from a stage
 *   - `whatsapp receive`  — give the running `walde dev` a message
 *   - `whatsapp template` — write a template, and read what Meta said about those of a stage
 */
export function createWhatsAppCommandGroup(deps: WhatsAppCommandGroupDependencies): Command {
  const status = new Command('status')
    .description('The WhatsApp numbers of each stage')
    .option(...PROJECT_OPTION)
    .option('--json', 'Print the numbers as JSON')
    .action(async ({ project, json }: { project?: string; json?: boolean }) => {
      await runWhatsApp(deps, async (command) => await command.status({ project, json: json === true }));
    });
  const use = new Command('use')
    .description('Give a stage one of your connected WhatsApp numbers')
    .argument('<number>', 'The phone number with its country code, or its id')
    .requiredOption('--target <stageName>', 'Project stage that receives and sends on it')
    .option(...IDENTIFIER_OPTION)
    .option('--move', 'Take the number from the stage or the identifier it has now, without asking')
    .option(...PROJECT_OPTION)
    .action(async (number: string, { identifier, move, project, target }: { target: string; identifier: string; move?: boolean; project?: string }) => {
      await runWhatsApp(deps, async (command) => await command.use({ number, stage: target, identifier, move: move === true, project }));
    });
  const release = new Command('release')
    .description('Take a WhatsApp number from a stage; it stays connected')
    .requiredOption('--target <stageName>', 'Project stage that uses it')
    .option(...IDENTIFIER_OPTION)
    .option(...PROJECT_OPTION)
    .action(async ({ identifier, project, target }: { target: string; identifier: string; project?: string }) => {
      await runWhatsApp(deps, async (command) => await command.release({ stage: target, identifier, project }));
    });

  const receive = new Command('receive')
    .description('Give the running walde dev a message, as a customer would send it; nothing reaches WhatsApp')
    .argument('[text]', 'What the customer writes: also the caption of --file, or the words of a voice note')
    .requiredOption('--from <phoneNumber>', 'The phone number of the customer, such as +393335550123')
    .option('--to <identifier>', 'The identifier of the number that receives the message', DEFAULT_WHATSAPP_IDENTIFIER)
    .option('--button <id>', 'The customer presses the button with this id')
    .option('--file <path>', 'The customer sends this file; an .ogg file is a voice note')
    .option('--port <port>', `The port walde dev serves on (${LOCAL_DEV_SERVER_PORT})`, Number, LOCAL_DEV_SERVER_PORT)
    .action(async (text: string | undefined, options: { from: string; to: string; button?: string; file?: string; port: number }) => {
      await runWhatsAppCommand(async (presenter) => await new CommandWhatsAppReceive(presenter).execute({ ...options, text }));
    });

  const createTemplate = new Command('create')
    .description('Scaffold a WhatsApp template in dev/cloud/src/templates')
    .argument('<name>', 'The name of the template, such as order-ready')
    .option('--target-path <path>', 'Project root path (defaults to the nearest workspace root)')
    .action(async (name: string, { targetPath }: { targetPath?: string }) => {
      await runWhatsAppCommand(async (presenter) => await new CommandWhatsAppTemplateCreate(presenter).execute({ name, targetPath }));
    });
  const listTemplates = new Command('list')
    .description('The templates of a stage and what Meta said about them')
    .requiredOption('--target <stageName>', 'Project stage whose code defines them')
    .option(...PROJECT_OPTION)
    .action(async ({ project, target }: { target: string; project?: string }) => {
      await runWhatsApp(deps, async (command) => await command.listTemplates({ stage: target, project }));
    });
  const template = new Command('template')
    .description('The messages Meta approves before you may write to a customer first')
    .addCommand(withCommonOptions(createTemplate))
    .addCommand(withCommonOptions(listTemplates));

  return new Command('whatsapp')
    .description('Choose which of your own WhatsApp numbers each stage uses, write message templates, and try your tasks with a message')
    .addCommand(withCommonOptions(status))
    .addCommand(withCommonOptions(use))
    .addCommand(withCommonOptions(release))
    .addCommand(withCommonOptions(receive))
    .addCommand(withCommonOptions(template));
}

async function runWhatsApp(deps: WhatsAppCommandGroupDependencies, run: (command: CommandWhatsApp) => Promise<void>): Promise<void> {
  await runWhatsAppCommand(async (presenter) => await run(new CommandWhatsApp({ ...deps, workspaceLookup: new FileWorkspaceConfigRepo() }, presenter)));
}

/** A user error or an SDK error prints `Error: <sentence>` and exits 1; anything else goes to the runtime. */
async function runWhatsAppCommand(run: (presenter: IWhatsAppPresenter) => Promise<void>): Promise<void> {
  const presenter = PresenterFactory.createWhatsAppPresenter();
  await new Runtime().run(async () => {
    try {
      await run(presenter);
    } catch (error) {
      if (!(error instanceof UserError || error instanceof WaldeError)) throw error;
      presenter.presentError(error);
    }
  });
}
