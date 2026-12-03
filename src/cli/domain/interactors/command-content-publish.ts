import { readFile } from 'fs/promises';

import { MakeWaldeAdmin, CredentialsProvider } from '@walde.ai/sdk';

import { IContentPresenter } from '@/cli/domain/ports/presenters/i-content-presenter';
import { WorkspaceConfigRepo, ProjectWorkspaceConfig } from '@walde.ai/sdk';
import { ResolveTarget } from './resolve-target';
import { ResolveContentLocale } from './resolve-content-locale';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { UserError } from '@/cli/domain/exceptions';

export interface ContentPublishOptions {
  key: string;
  name: string;
  body?: string;
  bodyFile?: string;
  metadata: Record<string, string>;
  siteId?: string;
  target?: string;
  noCacheInvalidation?: boolean;
  /** The `--locale` flag; absent, the site's primary language (else `en-us`) publishes. */
  locale?: string;
}

/**
 * Command interactor for `walde content publish`. Publishes one native post
 * inline through the SDK's `setContent` accessor: the format fixed to
 * `native:post:v01`, the state fixed to published, the locale resolved as
 * the `--locale` flag, else the site's primary language, else `en-us`, and
 * a repeated key superseding the previous content. Exactly one of `body`
 * and `bodyFile` carries the markdown text; `metadata` is a map of flat
 * primitive values.
 */
export class CommandContentPublish {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: IContentPresenter,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig
  ) {}

  async execute(options: ContentPublishOptions): Promise<void> {
    if ((options.body === undefined) === (options.bodyFile === undefined)) {
      throw new UserError('Exactly one of --body or --body-file is required.');
    }
    const body = options.body !== undefined ? options.body : await readFile(options.bodyFile ?? '', 'utf-8');

    let workspaceConfig: ProjectWorkspaceConfig | undefined;

    if (!options.siteId) {
      const found = await this.workspaceConfigRepo.findWorkspace();
      if (!found) {
        throw new UserError('No workspace detected and no --site-id provided. Either run from a workspace directory or specify --site-id option.');
      }
      workspaceConfig = found;
    }

    const { siteId } = await this.resolveTarget.execute({
      siteIdOption: options.siteId,
      targetOption: options.target,
      workspaceConfig
    });

    const config = await this.configLoader.execute();
    const walde = MakeWaldeAdmin({
      credentialsProvider: this.credentialsProvider,
      endpoint: config.settings.endpoint,
      clientId: config.settings.clientId,
      region: config.settings.region,
      s3ClientFactory: config.s3ClientFactory
    });

    const result = await new ResolveContentLocale(walde).execute({ flagLocale: options.locale, siteId });
    if (result.warning !== null) {
      this.presenter.showWarning(result.warning);
    }
    this.presenter.showPublishingLocale(result.locale, result.source);

    const publishResult = await walde.site({ id: siteId })
      .setContent({ key: options.key, name: options.name, metadata: options.metadata, body, locale: result.locale })
      .resolve();
    if (publishResult.isErr()) {
      this.presenter.showError(publishResult.unwrapErr().message);
      return;
    }

    this.presenter.showPublished(publishResult.value.id ?? '', publishResult.value.key);

    if (!options.noCacheInvalidation) {
      const invalidationResult = await walde.site({ id: siteId }).invalidateCache().resolve();
      if (invalidationResult.isErr()) {
        this.presenter.showWarning(`Cache invalidation failed: ${invalidationResult.unwrapErr().message}`);
      }
    }
  }
}
