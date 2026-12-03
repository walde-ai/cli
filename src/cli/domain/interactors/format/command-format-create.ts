import { MakeWaldeAdmin, CredentialsProvider, FileWorkspaceConfigRepo, FormatDefinition, FieldDefinition, FieldDefinitionInput, WaldeAdmin } from '@walde.ai/sdk';
import { IFormatPresenter, FormatCreatedFieldView, FormatTargetChoice } from '@/cli/domain/ports/presenters/i-format-presenter';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { UserError } from '@/cli/domain/exceptions';
import { ResolveFormatProject } from './resolve-format-project';
import {
  FieldSpec,
  FormatFieldTypeToken,
  MAX_FORMAT_FIELD_COUNT,
  ParseFieldSpec,
  assertValidFormatDefinition,
  deriveFieldName,
  emptyDefaultForType,
  fieldDefaultTextToValue,
  fieldLabelViolation,
  fieldTextDefaultViolation,
  formatNameViolation,
} from './parse-field-spec';

/** The created listing's view of one field: label, type, identifier, and the two authored attributes. */
const toCreatedFieldView = (field: FieldDefinition): FormatCreatedFieldView => ({
  friendlyName: field.friendlyName,
  type: field.type,
  identifier: field.name,
  referenceFormatId: field.referenceFormatId,
  options: field.options,
});

export interface FormatCreateOptions {
  projectId?: string;
  name?: string;
  fields?: string[];
}

/**
 * Command interactor for `walde format create`.
 *
 * Interactive by default with a fully-flagged non-interactive mode: whenever
 * `--name` and at least one `--field` are both supplied no prompt is shown;
 * whenever either is missing the interactive flow fills the gaps, prompting
 * only for what the flags did not provide.
 */
export class CommandFormatCreate {
  /** The admin client, built once on the first prompt that needs the network. */
  private waldePromise: Promise<WaldeAdmin> | null = null;

  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: IFormatPresenter,
    private readonly configLoader: ILoadConfig
  ) {}

  public async execute(options: FormatCreateOptions): Promise<void> {
    const projectId = await new ResolveFormatProject(new FileWorkspaceConfigRepo()).resolve(options.projectId);

    const flagFields = (options.fields ?? []).map((spec) => new ParseFieldSpec().parse(spec));
    let formatName: string;
    let fields: FieldSpec[];

    if (options.name !== undefined && flagFields.length > 0) {
      formatName = options.name;
      fields = flagFields;
      for (const field of fields) {
        this.showDerivedIdentifier(field.friendlyName);
      }
    } else {
      if (!this.canPrompt()) {
        this.reportMissingFlags(options.name, flagFields.length);
      }
      formatName = options.name !== undefined
        ? options.name
        : await this.promptFormatName(undefined);
      if (flagFields.length > 0) {
        fields = flagFields;
      } else {
        const prompted = await this.promptFieldLoop(projectId, []);
        if (prompted === null) {
          return;
        }
        fields = prompted;
      }
    }

    assertValidFormatDefinition(formatName, fields);

    const walde = await this.admin();

    this.presenter.startFormatOperation(`Creating format ${formatName}...`);

    try {
      const result = await walde
        .formats({ projectId })
        .create({ name: formatName, fields: fields as FieldDefinitionInput[] })
        .resolve();

      this.presenter.stopFormatOperation();

      if (result.isErr()) {
        this.presenter.showError(String(result.unwrapErr()));
        return;
      }

      const created = result.unwrap();
      this.presenter.presentFormatCreated({
        name: created.name,
        formatId: created.id,
        fields: created.fields.map(toCreatedFieldView),
      });
    } catch (error) {
      this.presenter.stopFormatOperation();
      this.presenter.showError(error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * The admin client, built lazily so a flag-mode run validates the whole
   * definition before touching the network, and an interactive run reaches
   * the network only when a reference field's target prompt needs it.
   */
  private async admin(): Promise<WaldeAdmin> {
    if (this.waldePromise === null) {
      this.waldePromise = this.configLoader.execute().then((config) => MakeWaldeAdmin({
        credentialsProvider: this.credentialsProvider,
        endpoint: config.settings.endpoint,
        clientId: config.settings.clientId,
        region: config.settings.region,
        s3ClientFactory: config.s3ClientFactory,
      }));
    }
    return this.waldePromise;
  }

  /**
   * The project's custom formats, the candidates a reference field's target
   * prompt offers (the native post is added by the presenter). A failed
   * listing stops the flow with the server's message.
   */
  private async listProjectFormats(projectId: string): Promise<FormatTargetChoice[] | null> {
    const walde = await this.admin();
    const result = await walde.formats({ projectId }).list().resolve();
    if (result.isErr()) {
      this.presenter.showError(String(result.unwrapErr()));
      return null;
    }
    return result.unwrap().map((format) => ({ id: format.id, name: format.name }));
  }

  private canPrompt(): boolean {
    return process.stdin.isTTY === true;
  }

  private reportMissingFlags(name: string | undefined, fieldCount: number): void {
    if (name === undefined) {
      throw new UserError('--name is required when the environment cannot prompt for it');
    }
    if (fieldCount === 0) {
      throw new UserError('at least one --field is required when the environment cannot prompt for it');
    }
    throw new UserError('unexpected missing format input');
  }

  private async promptFormatName(currentName: string | undefined): Promise<string> {
    let notice: string | undefined = undefined;
    while (true) {
      const answer = await this.presenter.requestFormatName({ currentName, notice });
      const violation = formatNameViolation(answer);
      if (violation === null) {
        return answer;
      }
      notice = violation;
    }
  }

  /** The field prompts; null when a prompt's network read failed and was reported. */
  private async promptFieldLoop(projectId: string, existing: FieldSpec[]): Promise<FieldSpec[] | null> {
    const fields = [...existing];
    while (true) {
      const field = await this.promptField(projectId, fields.map((f) => f.friendlyName));
      if (field === null) {
        return null;
      }
      fields.push(field);
      if (fields.length >= MAX_FORMAT_FIELD_COUNT) {
        this.presenter.showNotice(
          `A format can declare at most ${MAX_FORMAT_FIELD_COUNT} fields; stopping field entry.`
        );
        return fields;
      }
      const addAnother = await this.presenter.requestAddAnotherField();
      if (!addAnother) {
        return fields;
      }
    }
  }

  private async promptField(projectId: string, existingLabels: string[], current?: FieldSpec): Promise<FieldSpec | null> {
    let labelNotice: string | undefined = undefined;
    let friendlyName = '';
    while (true) {
      const answer = await this.presenter.requestFieldLabel({ currentName: current?.friendlyName, notice: labelNotice });
      const violation = fieldLabelViolation(answer) ?? this.duplicateLabelViolation(answer, existingLabels);
      if (violation === null) {
        friendlyName = answer;
        this.showDerivedIdentifier(friendlyName);
        break;
      }
      labelNotice = violation;
    }

    const type = await this.presenter.requestFieldType({ currentType: current?.type }) as FormatFieldTypeToken;

    // The two authored attributes follow the type: a reference field's target
    // (the project's formats are fetched first), a select field's options.
    let referenceFormatId = '';
    if (type === 'reference' || type === 'referenceList') {
      const target = await this.promptReferenceFormat(projectId, current);
      if (target === null) {
        return null;
      }
      referenceFormatId = target;
    }
    const options = type === 'select'
      ? await this.presenter.requestFieldSelectOptions({ currentOptions: current?.options })
      : [];

    const description = await this.presenter.requestFieldDescription({ currentDescription: current?.description });

    let defaultNotice: string | undefined = undefined;
    let defaultValue: string | number | string[] = emptyDefaultForType(type);
    while (true) {
      const answer = await this.presenter.requestFieldDefault({
        type,
        currentDefault: current !== undefined ? String(current.defaultValue) : undefined,
        notice: defaultNotice,
      });
      const violation = fieldTextDefaultViolation({ type, options }, answer);
      if (violation === null) {
        defaultValue = fieldDefaultTextToValue(type, answer);
        break;
      }
      defaultNotice = violation;
    }

    return { friendlyName, description, type, defaultValue, referenceFormatId, options };
  }

  /**
   * The target prompt of a reference field: the project's formats, fetched
   * first, with the stored target named in the edit flow.
   */
  private async promptReferenceFormat(projectId: string, current: FieldSpec | undefined): Promise<string | null> {
    const formats = await this.listProjectFormats(projectId);
    if (formats === null) {
      return null;
    }
    if (current === undefined) {
      return this.presenter.requestFieldReferenceFormat({ formats });
    }
    return this.presenter.requestFieldReferenceFormat({ formats, currentFormatId: current.referenceFormatId });
  }

  private showDerivedIdentifier(friendlyName: string): void {
    const identifier = deriveFieldName(friendlyName);
    if (identifier !== null) {
      this.presenter.showNotice(`Field '${friendlyName}' — identifier: ${identifier}`);
    }
  }

  private duplicateLabelViolation(friendlyName: string, existingLabels: string[]): string | null {
    const identifier = deriveFieldName(friendlyName);
    if (identifier === null) {
      return null;
    }
    if (existingLabels.some((label) => deriveFieldName(label) === identifier)) {
      return `Two fields derive the same identifier '${identifier}' in format definition; give each field a distinct label`;
    }
    return null;
  }
}
