import Table from 'cli-table3';
import { IFormatPresenter, FormatListItem, FormatPromptContext, FormatCreatedView, FormatCreatedFieldView, FormatTargetChoice } from '@/cli/domain/ports/presenters/i-format-presenter';
import { ISpinnerComponent } from '@/cli/domain/ports/presenters/components/i-spinner-component';
import { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';
import { PresenterConfig } from '@/cli/domain/ports/presenters/presenter-config';
import { FormatFieldTypeToken, FORMAT_FIELD_TYPE_TOKENS, NATIVE_FORMAT_ID } from '@/cli/domain/interactors/format/parse-field-spec';
import { CliTheme } from './cli-theme';

const FIELD_TYPE_LABELS: Record<FormatFieldTypeToken, string> = {
  string: 'String - single-line text',
  text: 'Text - multiline plain text',
  markdown: 'Markdown - rich text',
  date: 'Date - YYYY-MM-DD calendar date',
  number: 'Number',
  image: 'Image - assets/ URL',
  file: 'File - assets/ URL',
  select: 'Select - closed list of options',
  reference: 'Reference - one post',
  referenceList: 'Reference list - many posts',
};

/** The label of the native post format in the target-format prompt. */
const NATIVE_FORMAT_LABEL = `Post (${NATIVE_FORMAT_ID})`;

const FIELD_TYPE_CHOICES: Array<{ name: string; value: string }> = FORMAT_FIELD_TYPE_TOKENS.map(
  (token) => ({ name: FIELD_TYPE_LABELS[token], value: token })
);

/**
 * Format presenter implementation built on the shared component primitives.
 */
export class FormatPresenterV1 implements IFormatPresenter {
  constructor(
    private readonly spinner: ISpinnerComponent,
    private readonly prompt: IPromptComponent,
    private readonly config: PresenterConfig
  ) {}

  // --- progress ---

  public startFormatOperation(message: string): void {
    this.spinner.start(message);
  }

  public stopFormatOperation(): void {
    this.spinner.stop();
  }

  // --- list ---

  public presentFormats(formats: FormatListItem[]): void {
    if (formats.length === 0) {
      console.log(CliTheme.soft('No formats found.'));
      return;
    }

    const table = new Table({
      head: [CliTheme.accent('ID'), CliTheme.accent('NAME'), CliTheme.accent('FIELDS'), CliTheme.accent('UPDATED')],
      style: { head: [], border: [], 'padding-left': 0, 'padding-right': 2 },
      chars: {
        'top': '', 'top-mid': '', 'top-left': '', 'top-right': '',
        'bottom': '', 'bottom-mid': '', 'bottom-left': '', 'bottom-right': '',
        'left': '', 'left-mid': '', 'mid': '', 'mid-mid': '',
        'right': '', 'right-mid': '', 'middle': ' '
      }
    });

    for (const format of formats) {
      table.push([format.id, format.name, String(format.fieldCount), format.updatedAt]);
    }

    console.log(table.toString());
  }

  // --- interactive definition assembly ---

  public async requestFormatName(context: FormatPromptContext): Promise<string> {
    this.showNoticeFor(context.notice);
    if (context.currentName === undefined) {
      return this.prompt.text('Format name:');
    }
    const answer = await this.prompt.text(`Format name (${context.currentName}):`);
    return answer.trim() === '' ? context.currentName : answer;
  }

  public async requestFieldType(context: { currentType?: string }): Promise<string> {
    const suffix = context.currentType !== undefined ? ` (current: ${context.currentType})` : '';
    return this.prompt.select(`Field type${suffix}:`, FIELD_TYPE_CHOICES);
  }

  public async requestFieldLabel(context: FormatPromptContext): Promise<string> {
    this.showNoticeFor(context.notice);
    if (context.currentName === undefined) {
      return this.prompt.text('Field label:');
    }
    const answer = await this.prompt.text(`Field label (${context.currentName}):`);
    return answer.trim() === '' ? context.currentName : answer;
  }

  public async requestFieldDescription(context: { currentDescription?: string }): Promise<string> {
    const suffix = context.currentDescription !== undefined && context.currentDescription !== ''
      ? ` (${context.currentDescription})`
      : '';
    return this.prompt.text(`Optional description${suffix}:`);
  }

  public async requestFieldDefault(context: FormatPromptContext & { type: string }): Promise<string> {
    this.showNoticeFor(context.notice);
    const suffix = context.currentDefault !== undefined ? ` (current: ${context.currentDefault})` : '';
    return this.prompt.text(`Default value for the ${context.type} field${suffix}:`);
  }

  public async requestFieldReferenceFormat(context: { formats: FormatTargetChoice[]; currentFormatId?: string }): Promise<string> {
    const suffix = context.currentFormatId !== undefined ? ` (current: ${context.currentFormatId})` : '';
    const choices = [
      ...context.formats.map((format) => ({ name: `${format.name} (${format.id})`, value: format.id })),
      { name: NATIVE_FORMAT_LABEL, value: NATIVE_FORMAT_ID },
    ];
    return this.prompt.select(`Target format${suffix}:`, choices);
  }

  public async requestFieldSelectOptions(context: { currentOptions?: string[] }): Promise<string[]> {
    const options: string[] = [];
    // The edit flow prefills each existing option: an empty answer keeps it.
    for (const current of context.currentOptions ?? []) {
      const answer = await this.prompt.text(`Option (${current}):`);
      options.push(answer.trim() === '' ? current : answer.trim());
    }
    while (true) {
      const answer = await this.prompt.text('Option (empty to finish):');
      if (answer.trim() === '') {
        return options;
      }
      options.push(answer.trim());
    }
  }

  public async requestAddAnotherField(): Promise<boolean> {
    return this.prompt.confirm('Add another field?', false);
  }

  public async requestEditAnotherField(fieldLabel: string): Promise<boolean> {
    return this.prompt.confirm(`Edit field '${fieldLabel}'?`, false);
  }

  // --- delete ---

  public async requestDeleteConfirmation(formatId: string): Promise<boolean> {
    return this.prompt.confirm(
      `Delete format ${formatId}? The format definition will be deleted; existing posts are not deleted.`,
      false,
      { skipFlag: '--confirm' }
    );
  }

  // --- success lines ---

  public presentFormatCreated(format: FormatCreatedView): void {
    this.presentFormatFields('created', format);
    console.log();
    console.log(CliTheme.soft('Posts of this format are published from the hub, the SDK, or walde content push-custom.'));
  }

  public presentFormatEdited(format: FormatCreatedView): void {
    this.presentFormatFields('updated', format);
  }

  private presentFormatFields(verb: 'created' | 'updated', format: FormatCreatedView): void {
    console.log();
    console.log(CliTheme.accent(`✓ Format ${verb}: ${format.name} (${format.formatId})`));
    const typeCells = format.fields.map((field) => this.typeCell(field));
    const labelWidth = Math.max(...format.fields.map((field) => field.friendlyName.length));
    const typeWidth = Math.max(...typeCells.map((cell) => cell.length));
    for (const [index, field] of format.fields.entries()) {
      const label = field.friendlyName.padEnd(labelWidth);
      const type = (typeCells[index] as string).padEnd(typeWidth);
      console.log(`  ${label}  ${type}  identifier: ${field.identifier}`);
    }
  }

  /**
   * The type column of the created listing: the plain token, except for a
   * reference (`reference → <formatId>`) and a select (`select (<n> options)`).
   */
  private typeCell(field: FormatCreatedFieldView): string {
    if ((field.type === 'reference' || field.type === 'referenceList') && field.referenceFormatId !== '') {
      return `${field.type} → ${field.referenceFormatId}`;
    }
    if (field.type === 'select') {
      return `select (${field.options.length} options)`;
    }
    return field.type;
  }

  public presentFormatDeleted(formatId: string): void {
    console.log(CliTheme.accent(`✓ Format ${formatId} deleted`));
  }

  public presentDeletionCancelled(): void {
    console.log(CliTheme.soft('Deletion cancelled.'));
  }

  // --- shared output ---

  public showNotice(message: string): void {
    console.log(CliTheme.soft(message));
  }

  public showError(message: string): void {
    console.error(CliTheme.error(`✗ Error: ${message}`));
    process.exitCode = 1;
  }

  private showNoticeFor(notice: string | undefined): void {
    if (notice !== undefined) {
      console.log(CliTheme.error(`✗ ${notice}`));
    }
  }
}
