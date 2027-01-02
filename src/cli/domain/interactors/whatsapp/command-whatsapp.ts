import { formatPhoneNumber } from '@walde.ai/sdk';
import type { WhatsAppNumber } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { buildDeployChain, requireDeployStage, resolveDeployProject } from '@/cli/domain/interactors/deploy-project-context';
import type { DeployProjectContext, DeployProjectDependencies } from '@/cli/domain/interactors/deploy-project-context';
import { hubPageUrl } from '@/cli/domain/interactors/hub-page-url';
import type { IWhatsAppPresenter, WhatsAppRename } from '@/cli/domain/ports/presenters/i-whatsapp-presenter';
import { valueOf } from '@/cli/domain/utils/value-of';

/** The identifier of a number that code names none for. */
export const DEFAULT_WHATSAPP_IDENTIFIER = 'default';

export interface CommandWhatsAppUseOptions {
  readonly project?: string;
  /** The phone number in any spelling, or the id of the number. */
  readonly number: string;
  readonly stage: string;
  readonly identifier: string;
  /** Takes the number from the stage or the identifier it has now, without asking. */
  readonly move: boolean;
}

/**
 * `walde whatsapp` (spec issues/2026-12-23-whatsapp-connector, spec-01):
 * which of the tenant's WhatsApp numbers the stages of a project use, and
 * what Meta said about the templates of a stage.
 * Numbers are connected in the hub, because Meta's signup needs a browser.
 */
export class CommandWhatsApp {
  constructor(private readonly deps: DeployProjectDependencies, private readonly presenter: IWhatsAppPresenter) {}

  async status(options: { readonly project?: string; readonly json: boolean }): Promise<void> {
    const context = await resolveDeployProject(this.deps, options.project);
    const stages = valueOf(await context.walde.project({ id: context.projectId }).whatsapp().get().resolve());
    if (options.json) {
      this.presenter.presentStatusJson(stages);
      return;
    }
    this.presenter.presentStatus(context.projectName, stages);
  }

  /** Gives a stage a number. One that is in use changes its stage or its identifier only with `--move` or a yes at the prompt. */
  async use(options: CommandWhatsAppUseOptions): Promise<void> {
    const context = await resolveDeployProject(this.deps, options.project);
    const stage = requireDeployStage(context, options.stage);
    const number = await this.findNumber(context, options.number);
    const move = await this.allowsMove({ context, number, stage, options });
    if (move === 'declined') {
      this.presenter.presentMoveDeclined();
      return;
    }
    const { identifier } = options;
    const chain = buildDeployChain(() => context.walde.project({ id: context.projectId }).stage({ name: stage }).whatsapp()
      .use({ numberId: number.id, identifier, move: move === 'move' }));
    valueOf(await chain.resolve());
    this.presenter.presentUsed({ stage, identifier, number });
  }

  async release(options: { readonly project?: string; readonly stage: string; readonly identifier: string }): Promise<void> {
    const context = await resolveDeployProject(this.deps, options.project);
    const stage = requireDeployStage(context, options.stage);
    const { identifier } = options;
    const chain = buildDeployChain(() => context.walde.project({ id: context.projectId }).stage({ name: stage }).whatsapp().release({ identifier }));
    valueOf(await chain.resolve());
    this.presenter.presentReleased({ stage, identifier });
  }

  /** The templates of a stage, for each of its numbers: two of them can be in different accounts at Meta. */
  async listTemplates(options: { readonly project?: string; readonly stage: string }): Promise<void> {
    const context = await resolveDeployProject(this.deps, options.project);
    const stage = requireDeployStage(context, options.stage);
    const stages = valueOf(await context.walde.project({ id: context.projectId }).whatsapp().get().resolve());
    const numbers = stages.find((candidate) => candidate.stage === stage)?.numbers ?? [];
    const reviews = await Promise.all(numbers.map(async ({ identifier, number }) => ({
      identifier, templates: valueOf(await context.walde.whatsapp().number({ id: number.id }).templates().list().resolve()),
    })));
    this.presenter.presentTemplates(stage, reviews);
  }

  private async findNumber(context: DeployProjectContext, wanted: string): Promise<WhatsAppNumber> {
    const numbers = valueOf(await context.walde.whatsapp().numbers().list().resolve());
    if (numbers.length === 0) {
      const { settings } = await this.deps.configLoader.execute();
      throw new UserError(`no WhatsApp number is connected. Connect one at ${hubPageUrl(settings.endpoint, '/settings/connections')}`);
    }
    const digits = wanted.replace(/[^\d]/g, '');
    const number = numbers.find(({ id, phoneNumber }) => digits !== '' && (id === wanted || phoneNumber === `+${digits}`));
    if (number === undefined) {
      const connected = numbers.map(({ phoneNumber }) => formatPhoneNumber(phoneNumber)).join(', ');
      throw new UserError(`${wanted} is not a connected WhatsApp number. Connected: ${connected}.`);
    }
    return number;
  }

  private async allowsMove({ context, number, stage, options }: {
    readonly context: DeployProjectContext;
    readonly number: WhatsAppNumber;
    readonly stage: string;
    readonly options: Pick<CommandWhatsAppUseOptions, 'identifier' | 'move'>;
  }): Promise<'move' | 'stay' | 'declined'> {
    const { usedBy } = number;
    if (options.move) return 'move';
    if (usedBy === null) return 'stay';
    if (usedBy.projectId === context.projectId && usedBy.stage === stage) {
      const rename = { phoneNumber: number.phoneNumber, stage, fromIdentifier: usedBy.identifier, toIdentifier: options.identifier };
      return usedBy.identifier === options.identifier || await this.allowsRename(rename) ? 'stay' : 'declined';
    }
    const move = {
      phoneNumber: number.phoneNumber,
      projectName: await this.nameOf(context, usedBy.projectId),
      fromStage: usedBy.stage,
      toStage: stage,
    };
    if (!this.presenter.hasTerminal()) {
      throw new UserError(`${formatPhoneNumber(move.phoneNumber)} is used by ${move.projectName} ${move.fromStage}. Pass --move to move it to ${stage}.`);
    }
    return await this.presenter.confirmMove(move) ? 'move' : 'declined';
  }

  /** The same stage keeps the number, but the code that uses its identifier no longer finds it. */
  private async allowsRename(rename: WhatsAppRename): Promise<boolean> {
    const { phoneNumber, stage, fromIdentifier, toIdentifier } = rename;
    if (!this.presenter.hasTerminal()) {
      throw new UserError(`${stage} uses ${formatPhoneNumber(phoneNumber)} as ${fromIdentifier}. Pass --move to rename it to ${toIdentifier}.`);
    }
    return await this.presenter.confirmRename(rename);
  }

  /** The id stands in for a project that cannot be read, for example one that was deleted. */
  private async nameOf(context: DeployProjectContext, projectId: string): Promise<string> {
    if (projectId === context.projectId) return context.projectName;
    const project = await context.walde.project({ id: projectId }).get().resolve();
    return project.isErr() ? projectId : project.unwrap().name;
  }
}
