/**
 * One field line of the created/updated-format output: the label, its type
 * token, and the identifier derived from the label — the value frontend
 * code will query content by.
 */
export interface FormatCreatedFieldView {
  friendlyName: string;
  type: string;
  identifier: string;
  /** The target format of a reference field; empty on every other type. */
  referenceFormatId: string;
  /** The allowed values of a select field; empty on every other type. */
  options: string[];
}

/**
 * One format offered as a reference target: its id and display name.
 */
export interface FormatTargetChoice {
  id: string;
  name: string;
}

/**
 * The created/updated-format confirmation payload.
 */
export interface FormatCreatedView {
  name: string;
  formatId: string;
  fields: FormatCreatedFieldView[];
}

/**
 * One row of the `walde format list` table.
 */
export interface FormatListItem {
  id: string;
  name: string;
  fieldCount: number;
  updatedAt: string;
}

/**
 * Prompt context shared by the definition prompts: `currentName` /
 * `currentDefault` prefill the answer for the edit flow (an empty answer
 * keeps a prefillable current value), and `notice` restates the rule the
 * previous answer violated so the interactive flow can re-prompt.
 */
export interface FormatPromptContext {
  currentName?: string;
  currentDefault?: string;
  notice?: string;
}

/**
 * Presenter contract for the format management commands.
 *
 * Used by `walde format list`, `walde format create`, `walde format edit`,
 * and `walde format delete`. All rendering and prompting lives here so the
 * interactors stay free of terminal concerns.
 */
export interface IFormatPresenter {
  // progress around each API call
  startFormatOperation(message: string): void;
  stopFormatOperation(): void;

  // list
  presentFormats(formats: FormatListItem[]): void;

  // interactive definition assembly
  requestFormatName(context: FormatPromptContext): Promise<string>;
  requestFieldType(context: { currentType?: string }): Promise<string>;
  requestFieldLabel(context: FormatPromptContext): Promise<string>;
  requestFieldDescription(context: { currentDescription?: string }): Promise<string>;
  requestFieldDefault(context: FormatPromptContext & { type: string }): Promise<string>;
  /**
   * Prompts the target format of a reference field: a select among the
   * project's formats (labelled `<name> (<id>)`) plus the native post. In the
   * edit flow `currentFormatId` restates the stored target in the message.
   */
  requestFieldReferenceFormat(context: { formats: FormatTargetChoice[]; currentFormatId?: string }): Promise<string>;
  /**
   * Prompts the options of a select field one at a time, an empty answer
   * finishing; in the edit flow each existing option is prefilled and an
   * empty answer keeps it.
   */
  requestFieldSelectOptions(context: { currentOptions?: string[] }): Promise<string[]>;
  requestAddAnotherField(): Promise<boolean>;
  requestEditAnotherField(fieldLabel: string): Promise<boolean>;

  // delete
  requestDeleteConfirmation(formatId: string): Promise<boolean>;

  // success lines
  presentFormatCreated(format: FormatCreatedView): void;
  presentFormatEdited(format: FormatCreatedView): void;
  presentFormatDeleted(formatId: string): void;
  presentDeletionCancelled(): void;

  // shared output
  showNotice(message: string): void;
  showError(message: string): void;
}
