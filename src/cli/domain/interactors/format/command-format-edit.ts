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

/** The updated listing's view of one field: label, type, identifier, and the two authored attributes. */
const toUpdatedFieldView = (field: FieldDefinition): FormatCreatedFieldView => ({
  friendlyName: field.friendlyName,
  type: field.type,
  identifier: field.name,
  referenceFormatId: field.referenceFormatId,
  options: field.options,
});

export interface FormatEditOptions {
  projectId?: string;
  name?: string;
  fields?: string[];
}

/**
 * Command interactor for `walde format edit <formatId>`.
 *
 * Edits a format with wholesale-replacement semantics: every field of the
 * resulting list replaces the stored set as one operation. When `--name`
 * and at least one `--field` are both supplied the edit is sent directly
 * from the flags without a pre-fetch; otherwise the current definition is
 * fetched so the interactive prompts are prefilled, with per-field editing
 * in format order before the add-another question.
 */
export class CommandFormatEdit {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: IFormatPresenter,
    private readonly configLoader: ILoadConfig
  ) {}

  public async execute(formatId: string, options: FormatEditOptions): Promise<void> {
    const projectId = await new ResolveFormatProject(new FileWorkspaceConfigRepo()).resolve(options.projectId);

    const flagFields = (options.fields ?? []).map((spec) => new ParseFieldSpec().parse(spec));
    const fullyFlagged = options.name !== undefined && flagFields.length > 0;

    let formatName: string;
    let fields: FieldSpec[];

    if (fullyFlagged) {
      formatName = options.name as string;
      fields = flagFields;
      for (const field of fields) {
        this.showDerivedIdentifier(field.friendlyName);
      }
    } else {
      if (!this.canPrompt()) {
        this.reportMissingFlags(options.name, flagFields.length);
      }
      const current = await this.fetchCurrentDefinition(projectId, formatId);
      if (current === null) {
        return;
      }
      this.presenter.showNotice(
        'Submitting replaces the entire definition: the name and the full field set you enter replace the stored ones as one operation, and fields you do not re-enter are dropped.'
      );
      formatName = options.name !== undefined
        ? options.name
        : await this.promptFormatName(current.name);
      if (flagFields.length > 0) {
        fields = flagFields;
      } else {
        const prompted = await this.promptFieldLoopFrom(projectId, current);
        if (prompted === null) {
          return;
        }
        fields = prompted;
      }
    }

    assertValidFormatDefinition(formatName, fields);

    const walde = await this.admin();

    this.presenter.startFormatOperation(`Updating format ${formatId}...`);

    try {
      const result = await walde
        .formats({ projectId })
        .edit({ formatId, name: formatName, fields: fields as FieldDefinitionInput[] })
        .resolve();

      this.presenter.stopFormatOperation();

      if (result.isErr()) {
        this.presenter.showError(String(result.unwrapErr()));
        return;
      }

      const updated = result.unwrap();
      this.presenter.presentFormatEdited({
        name: updated.name,
        formatId: updated.id,
        fields: updated.fields.map(toUpdatedFieldView),
      });
    } catch (error) {
      this.presenter.stopFormatOperation();
      this.presenter.showError(error instanceof Error ? error.message : String(error));
    }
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

  /**
   * The admin client, built once per run and shared by the definition fetch,
   * the project-format listing a reference target prompt needs, and the edit.
   */
  private waldePromise: Promise<WaldeAdmin> | null = null;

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

  private async fetchCurrentDefinition(projectId: string, formatId: string): Promise<FormatDefinition | null> {
    const walde = await this.admin();

    this.presenter.startFormatOperation(`Fetching format ${formatId}...`);

    try {
      const result = await walde.formats({ projectId }).get({ formatId }).resolve();

      this.presenter.stopFormatOperation();

      if (result.isErr()) {
        this.presenter.showError(String(result.unwrapErr()));
        return null;
      }

      return result.unwrap();
    } catch (error) {
      this.presenter.stopFormatOperation();
      this.presenter.showError(error instanceof Error ? error.message : String(error));
      return null;
    }
  }

  private async promptFormatName(currentName: string): Promise<string> {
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
  private async promptFieldLoopFrom(projectId: string, current: FormatDefinition): Promise<FieldSpec[] | null> {
    const fields: FieldSpec[] = current.fields.map((field) => ({
      friendlyName: field.friendlyName,
      description: field.description,
      type: field.type,
      defaultValue: field.defaultValue,
      referenceFormatId: field.referenceFormatId,
      options: field.options,
    }));

    for (const field of fields) {
      const editField = await this.presenter.requestEditAnotherField(field.friendlyName);
      if (editField) {
        const replacement = await this.promptField(
          projectId,
          fields.map((f) => f.friendlyName),
          field
        );
        if (replacement === null) {
          return null;
        }
        field.friendlyName = replacement.friendlyName;
        field.description = replacement.description;
        field.type = replacement.type;
        field.defaultValue = replacement.defaultValue;
        field.referenceFormatId = replacement.referenceFormatId;
        field.options = replacement.options;
      }
    }

    while (true) {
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
      const added = await this.promptField(projectId, fields.map((f) => f.friendlyName));
      if (added === null) {
        return null;
      }
      fields.push(added);
    }
  }

  private async promptField(projectId: string, existingLabels: string[], current?: FieldSpec): Promise<FieldSpec | null> {
    let labelNotice: string | undefined = undefined;
    let friendlyName = '';
    while (true) {
      const answer = await this.presenter.requestFieldLabel({ currentName: current?.friendlyName, notice: labelNotice });
      const violation = fieldLabelViolation(answer) ?? this.duplicateLabelViolation(answer, existingLabels, current?.friendlyName);
      if (violation === null) {
        friendlyName = answer;
        this.showDerivedIdentifier(friendlyName);
        break;
      }
      labelNotice = violation;
    }

    const type = await this.presenter.requestFieldType({ currentType: current?.type }) as FormatFieldTypeToken;

    // The two authored attributes follow the type: a reference field's target
    // (the project's formats are fetched first, the stored one prefilled), a
    // select field's options (the stored ones prefilled).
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

  private duplicateLabelViolation(friendlyName: string, existingLabels: string[], currentLabel?: string): string | null {
    const identifier = deriveFieldName(friendlyName);
    if (identifier === null) {
      return null;
    }
    if (currentLabel !== undefined && deriveFieldName(currentLabel) === identifier) {
      return null;
    }
    if (existingLabels.some((label) => deriveFieldName(label) === identifier)) {
      return `Two fields derive the same identifier '${identifier}' in format definition; give each field a distinct label`;
    }
    return null;
  }
}
