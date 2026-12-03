import { readFile } from 'fs/promises';

import { MakeWaldeAdmin, CredentialsProvider, WorkspaceConfigRepo, ProjectWorkspaceConfig } from '@walde.ai/sdk';

import { IContentPresenter } from '@/cli/domain/ports/presenters/i-content-presenter';
import { ResolveTarget } from './resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { UserError } from '@/cli/domain/exceptions';

/** The native post format, which `content push` and `content publish` own. */
const NATIVE_POST_FORMAT_ID = 'native:post:v01';

export interface ContentPushCustomOptions {
  filePath: string;
  siteId?: string;
  target?: string;
  /** The `--locale` flag: required by the command, the locale of the published version. */
  locale: string;
  noCacheInvalidation?: boolean;
}

/**
 * The typed custom-format document `walde content push-custom` reads: a
 * custom format id, the stable key, the human-readable name, and the field
 * values keyed by field name — a string for every scalar, `select`, and
 * `reference` field, a finite number for `number`, an array of content ids
 * for `referenceList`. An omitted field is backfilled from its default by
 * the server; every semantic rejection is the server's `400`.
 */
interface CustomContentDocument {
  formatId: string;
  key: string;
  name: string;
  fields: Record<string, string | number | string[]>;
}

/**
 * Command interactor for `walde content push-custom <file>`. Publishes one
 * custom-format post with typed field values from a JSON file through the
 * SDK's `setCustomContent` accessor, following `walde content publish` step
 * by step: the workspace lookup and stage resolution, the `Publishing
 * locale:` line, the publish, the identity line, and the cache invalidation
 * with its warning. The file is validated before any network call; the
 * native format is refused locally, `content push` and `content publish`
 * owning that contract.
 */
export class CommandContentPushCustom {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: IContentPresenter,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig
  ) {}

  async execute(options: ContentPushCustomOptions): Promise<void> {
    // The document is read and validated before anything touches the network.
    const document = await this.readDocument(options.filePath);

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

    this.presenter.showPublishingLocale(options.locale, 'flag');

    const publishResult = await walde.site({ id: siteId })
      .setCustomContent({ formatId: document.formatId, key: document.key, name: document.name, locale: options.locale, fields: document.fields })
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

  /**
   * Reads and validates the document: an object whose `formatId` is a
   * non-empty custom format id (the native one is refused, pointing at the
   * two commands that author native posts), whose `key` and `name` are
   * non-empty strings, and whose `fields` is an object whose values are
   * strings, finite numbers, or arrays of strings. A malformed member is a
   * user error naming it.
   */
  private async readDocument(filePath: string): Promise<CustomContentDocument> {
    let text: string;
    try {
      text = await readFile(filePath, 'utf-8');
    } catch (error) {
      throw new UserError(`Cannot read the content file '${filePath}': ${error instanceof Error ? error.message : String(error)}`);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      throw new UserError(`The content file '${filePath}' is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new UserError(`The content file '${filePath}' must hold a JSON object with the members formatId, key, name, and fields`);
    }

    const record = parsed as Record<string, unknown>;
    const formatId = requireNonEmptyString(record, 'formatId');
    if (formatId === NATIVE_POST_FORMAT_ID) {
      throw new UserError(`'${NATIVE_POST_FORMAT_ID}' is the native post format: publish native posts with walde content push or walde content publish`);
    }
    const key = requireNonEmptyString(record, 'key');
    const name = requireNonEmptyString(record, 'name');

    const fields = record.fields;
    if (fields === null || typeof fields !== 'object' || Array.isArray(fields)) {
      throw new UserError(`The member 'fields' of the content file must be an object keyed by field name`);
    }
    const validatedFields: Record<string, string | number | string[]> = {};
    for (const [fieldName, value] of Object.entries(fields as Record<string, unknown>)) {
      validatedFields[fieldName] = requireFieldValue(fieldName, value);
    }

    return { formatId, key, name, fields: validatedFields };
  }
}

function requireNonEmptyString(record: Record<string, unknown>, member: string): string {
  const value = record[member];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new UserError(`The member '${member}' of the content file is required and must be a non-empty string`);
  }
  return value.trim();
}

/**
 * A field value's JSON shape: a string, a finite number, or an array of
 * strings. The internal `keyvalue` token is not expressible — an object
 * value is refused naming the field.
 */
function requireFieldValue(fieldName: string, value: unknown): string | number | string[] {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (Array.isArray(value) && value.every((element) => typeof element === 'string')) {
    return value as string[];
  }
  throw new UserError(
    `The field '${fieldName}' of the content file must be a string, a finite number, or an array of strings (the native metadata object is not expressible here)`
  );
}
