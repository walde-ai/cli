import { UserError } from '@/cli/domain/exceptions';

/**
 * The ten user-selectable field-type tokens: the seven scalars, `select` (a
 * closed list of options), and the two reference types. The internal
 * `keyvalue` token is deliberately absent: it is never offered and is
 * rejected as unknown.
 */
export type FormatFieldTypeToken = 'string' | 'text' | 'markdown' | 'date' | 'number' | 'image' | 'file' | 'select' | 'reference' | 'referenceList';

export const FORMAT_FIELD_TYPE_TOKENS: readonly FormatFieldTypeToken[] = [
  'string',
  'text',
  'markdown',
  'date',
  'number',
  'image',
  'file',
  'select',
  'reference',
  'referenceList',
];

export const MIN_FORMAT_FIELD_COUNT = 1;
export const MAX_FORMAT_FIELD_COUNT = 20;
export const MAX_FORMAT_NAME_LENGTH = 60;
export const MAX_FIELD_NAME_LENGTH = 40;
export const MAX_FIELD_FRIENDLY_NAME_LENGTH = 60;
/** The API's option bounds, mirrored so a flag-mode spec fails before any request. */
export const MAX_SELECT_OPTIONS = 50;
export const MAX_SELECT_OPTION_LENGTH = 60;
export const RESERVED_FORMAT_NAME = 'Post';
export const ASSET_URL_PREFIX = 'assets/';
/** The id of the native post format, the one non-custom target a reference may name. */
export const NATIVE_FORMAT_ID = 'native:post:v01';

const FIELD_NAME_PATTERN = /^[a-z][a-zA-Z0-9]*$/;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * One typed field slot assembled from a `--field` spec or an interactive
 * answer: the label is the authored attribute — the identifier is derived
 * from it locally for display, and by the server on submit. A reference
 * field names its target format in `referenceFormatId` and a select field
 * lists its options; both are empty on every other type.
 */
export interface FieldSpec {
  friendlyName: string;
  description: string;
  type: FormatFieldTypeToken;
  defaultValue: string | number | string[];
  referenceFormatId: string;
  options: string[];
}

const isFormatFieldTypeToken = (token: string): token is FormatFieldTypeToken =>
  (FORMAT_FIELD_TYPE_TOKENS as readonly string[]).includes(token);

const isReferenceType = (type: FormatFieldTypeToken): boolean => type === 'reference' || type === 'referenceList';

const isLeapYear = (year: number): boolean =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

const daysInMonth = (year: number, month: number): number => {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30;
  }
  return 31;
};

const isCalendarDate = (value: string): boolean => {
  const match = ISO_DATE_PATTERN.exec(value);
  if (match === null) {
    return false;
  }
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  if (month < 1 || month > 12) {
    return false;
  }
  return day >= 1 && day <= daysInMonth(year, month);
};

const isAssetUrl = (value: string): boolean =>
  value.length > ASSET_URL_PREFIX.length && value.startsWith(ASSET_URL_PREFIX);

/**
 * The default applied when a spec omits the default segment: the number 0
 * for `number`, the empty array for `referenceList`, the empty string for
 * every other type.
 */
export const emptyDefaultForType = (type: FormatFieldTypeToken): string | number | string[] => {
  if (type === 'number') {
    return 0;
  }
  if (type === 'referenceList') {
    return [];
  }
  return '';
};

/**
 * Derives the field's camelCase identifier from its label — the CLI mirror
 * of the API's authoritative `deriveFieldName`, kept algorithmically
 * identical so the identifier shown before submit is the identifier the
 * server derives. Returns null when the label cannot derive a valid
 * identifier (no letters or digits, a digit-first first word, or a derived
 * identifier over 40 characters).
 */
export const deriveFieldName = (friendlyName: string): string | null => {
  const words = friendlyName.trim().match(/[A-Za-z0-9]+/g) ?? [];
  if (words.length === 0) {
    return null;
  }

  const candidate = words
    .map((word, index) => {
      if (index === 0) {
        return word.toLowerCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join('');

  if (!/^[a-z]/.test(candidate)) {
    return null;
  }
  if (candidate.length > MAX_FIELD_NAME_LENGTH) {
    return null;
  }
  if (!FIELD_NAME_PATTERN.test(candidate)) {
    return null;
  }
  return candidate;
};

/**
 * Format-name rule: non-empty, at most 60 characters, and not the reserved
 * native name `Post` (case-insensitive). Returns the violation message or
 * null when the name is valid.
 */
export const formatNameViolation = (name: string): string | null => {
  if (name.length === 0) {
    return 'Format name must be a non-empty string';
  }
  if (name.length > MAX_FORMAT_NAME_LENGTH) {
    return `Format name must be at most ${MAX_FORMAT_NAME_LENGTH} characters (got ${name.length})`;
  }
  if (name.toLowerCase() === RESERVED_FORMAT_NAME.toLowerCase()) {
    return `Format name '${name}' is reserved for the native format`;
  }
  return null;
};

/**
 * Field-label rule: non-empty after trimming, at most 60 characters, and
 * derivable into an identifier of at most 40 characters. Returns the
 * violation message or null when the label is valid.
 */
export const fieldLabelViolation = (friendlyName: string): string | null => {
  if (friendlyName.trim().length === 0) {
    return 'Field label must be a non-empty string after trimming';
  }
  if (friendlyName.length > MAX_FIELD_FRIENDLY_NAME_LENGTH) {
    return `Field label must be at most ${MAX_FIELD_FRIENDLY_NAME_LENGTH} characters (got ${friendlyName.length})`;
  }
  if (deriveFieldName(friendlyName) === null) {
    return `Field label '${friendlyName}' cannot derive a valid identifier: start it with a letter, keep it to letters and digits, and keep the derived identifier within ${MAX_FIELD_NAME_LENGTH} characters`;
  }
  return null;
};

/**
 * Type-token rule: the token must be one of the ten user-selectable ones.
 * The internal `keyvalue` token fails this check like any other unknown
 * token. Returns the violation message or null when the token is valid.
 */
export const fieldTypeViolation = (type: string): string | null => {
  if (!isFormatFieldTypeToken(type)) {
    return `Unknown field type '${type}'. The supported types are: ${FORMAT_FIELD_TYPE_TOKENS.join(', ')}`;
  }
  return null;
};

/**
 * Target-format rule: a reference field names a non-empty target format,
 * every other type names none, and a reference field carries no options.
 * The target's project membership stays server-side. Returns the violation
 * message or null when the attribute is valid.
 */
export const fieldReferenceFormatViolation = (field: FieldSpec): string | null => {
  if (isReferenceType(field.type)) {
    if (field.referenceFormatId.trim() === '') {
      return `Field '${field.friendlyName}' is a ${field.type} and must name its target format (referenceFormatId)`;
    }
    if (field.options.length > 0) {
      return `Field '${field.friendlyName}' is a ${field.type} and cannot carry options; only select fields list their allowed values`;
    }
    return null;
  }
  if (field.referenceFormatId !== '') {
    return `Field '${field.friendlyName}' is of type '${field.type}' and cannot carry a referenceFormatId; only reference and referenceList fields name a target format`;
  }
  return null;
};

/**
 * Options rule, the API's bounds mirrored: a select field declares between
 * 1 and 50 options, each non-empty after trimming and at most 60 characters,
 * unique; every other type declares none. Returns the violation message or
 * null when the attribute is valid.
 */
export const fieldOptionsViolation = (field: FieldSpec): string | null => {
  if (field.type !== 'select') {
    if (field.options.length > 0) {
      return `Field '${field.friendlyName}' is of type '${field.type}' and cannot carry options; only select fields list their allowed values`;
    }
    return null;
  }
  if (field.options.length === 0) {
    return `Field '${field.friendlyName}' is a select and must declare at least one option`;
  }
  if (field.options.length > MAX_SELECT_OPTIONS) {
    return `Field '${field.friendlyName}' declares ${field.options.length} options; a select field admits at most ${MAX_SELECT_OPTIONS}`;
  }
  const seen = new Set<string>();
  for (const option of field.options) {
    if (option.trim().length === 0) {
      return `Field '${field.friendlyName}' declares an option that is empty; every option must be a non-empty string`;
    }
    if (option.length > MAX_SELECT_OPTION_LENGTH) {
      return `Field '${field.friendlyName}' declares an option of ${option.length} characters; every option must be at most ${MAX_SELECT_OPTION_LENGTH} characters`;
    }
    if (seen.has(option)) {
      return `Field '${field.friendlyName}' declares the option '${option}' more than once; options must be unique`;
    }
    seen.add(option);
  }
  return null;
};

/**
 * Default-value rule applied to raw text (a `--field` default segment or an
 * interactive answer): any string for `string`, `text`, and `markdown`; the
 * empty string or a real `YYYY-MM-DD` calendar date for `date`; a finite
 * number for `number`; the empty string or an `assets/` URL for `image` and
 * `file`; only the empty text for the two reference types (a reference
 * defaults to none); and, for `select`, the empty text or one of the
 * field's options. Returns the violation message or null when the text is
 * valid.
 */
export const fieldTextDefaultViolation = (field: { type: FormatFieldTypeToken; options: string[] }, text: string): string | null => {
  const type = field.type;
  if (type === 'string' || type === 'text' || type === 'markdown') {
    return null;
  }
  if (type === 'date') {
    if (text === '' || isCalendarDate(text)) {
      return null;
    }
    return `The '${type}' default must be empty or a YYYY-MM-DD calendar date (got '${text}')`;
  }
  if (type === 'number') {
    const parsed = Number(text.trim());
    if (text.trim() !== '' && Number.isFinite(parsed)) {
      return null;
    }
    return `The 'number' default must be a finite number (got '${text}')`;
  }
  if (type === 'reference' || type === 'referenceList') {
    if (text === '') {
      return null;
    }
    return `A ${type} field defaults to none (the empty ${type === 'referenceList' ? 'array' : 'string'}); a default pointing at a content id would name a different post on every other site`;
  }
  if (type === 'select') {
    if (text === '' || field.options.includes(text)) {
      return null;
    }
    return `The 'select' default must be empty or one of the options (${field.options.join(', ')}); got '${text}'`;
  }
  if (text === '' || isAssetUrl(text)) {
    return null;
  }
  return `The '${type}' default must be empty or a path beginning with 'assets/' (got '${text}')`;
};

/**
 * Converts a validated raw-text default into the stored value: a finite
 * number for `number`, the empty array for `referenceList`, the text itself
 * for every other type.
 */
export const fieldDefaultTextToValue = (type: FormatFieldTypeToken, text: string): string | number | string[] => {
  if (type === 'number') {
    return Number(text.trim());
  }
  if (type === 'referenceList') {
    return [];
  }
  return text;
};

/**
 * Field-list rules: the derived identifiers must be unique within the
 * assembled list, and the list must contain between 1 and 20 fields.
 * Returns the violation message or null when the list is valid.
 */
export const fieldListViolation = (fields: FieldSpec[]): string | null => {
  if (fields.length < MIN_FORMAT_FIELD_COUNT || fields.length > MAX_FORMAT_FIELD_COUNT) {
    return `A format must declare between ${MIN_FORMAT_FIELD_COUNT} and ${MAX_FORMAT_FIELD_COUNT} fields (got ${fields.length})`;
  }
  const seen = new Set<string>();
  for (const field of fields) {
    const identifier = deriveFieldName(field.friendlyName);
    if (identifier === null) {
      return fieldLabelViolation(field.friendlyName);
    }
    if (seen.has(identifier)) {
      return `Two fields derive the same identifier '${identifier}' in format definition; give each field a distinct label`;
    }
    seen.add(identifier);
  }
  return null;
};

/**
 * Validates an assembled definition before any SDK call, raising a
 * `UserError` carrying the first violated rule so `Runtime` renders it.
 */
export const assertValidFormatDefinition = (name: string, fields: FieldSpec[]): void => {
  const nameViolation = formatNameViolation(name);
  if (nameViolation !== null) {
    throw new UserError(nameViolation);
  }
  for (const field of fields) {
    const violation = fieldLabelViolation(field.friendlyName)
      ?? fieldTypeViolation(field.type)
      ?? fieldReferenceFormatViolation(field)
      ?? fieldOptionsViolation(field)
      ?? fieldTextDefaultViolation(field, String(field.defaultValue));
    if (violation !== null) {
      throw new UserError(violation);
    }
  }
  const listViolation = fieldListViolation(fields);
  if (listViolation !== null) {
    throw new UserError(listViolation);
  }
};

const INTERACTIVE_FLOW_HINT = 'Run the interactive flow (omit --field) to enter values of any shape';

/**
 * Pure parser for the `--field` grammar `label:type:default`.
 *
 * The spec is split on every colon and each segment is trimmed. The first
 * segment is the field's label — free text that may contain spaces, from
 * which the identifier is derived. The type segment is either a plain token
 * or a parameterized one: `reference=<formatId>` and `referenceList=<formatId>`
 * name the target format, `select=<option>|<option>|…` lists the options
 * separated by `|`. Two segments (`label:type`) omit the default and the
 * type's empty default applies — the number 0 for `number`, the empty array
 * for `referenceList`, the empty string otherwise. Three segments carry the
 * default explicitly; an empty third segment (`label:type:`) applies the same
 * type empty default. One segment means the type is missing; four or more
 * mean the value itself contains a colon, which the grammar cannot express —
 * both are malformed and the error message points at the interactive flow,
 * where defaults of any shape and non-empty descriptions can be entered.
 * A label containing a colon, an option containing one, or a target format
 * id containing a pipe are equally inexpressible.
 */
export class ParseFieldSpec {
  public parse(spec: string): FieldSpec {
    const segments = spec.split(':').map((segment) => segment.trim());

    if (segments.length === 1) {
      throw new UserError(
        `Invalid --field spec '${spec}': the field type is missing. Use label:type or label:type:default`
      );
    }
    if (segments.length >= 4) {
      throw new UserError(
        `Invalid --field spec '${spec}': the value contains a colon, which the --field grammar cannot express. ${INTERACTIVE_FLOW_HINT}`
      );
    }

    const [friendlyName, typeSegment, defaultSegment] = segments;

    if (friendlyName === '') {
      throw new UserError(`Invalid --field spec '${spec}': the field label segment is empty`);
    }
    const labelViolation = fieldLabelViolation(friendlyName);
    if (labelViolation !== null) {
      throw new UserError(`Invalid --field spec '${spec}': ${labelViolation}`);
    }

    const { type, referenceFormatId, options } = this.parseTypeSegment(spec, typeSegment);

    const typedType = type as FormatFieldTypeToken;
    const assembled: FieldSpec = { friendlyName, description: '', type: typedType, defaultValue: '', referenceFormatId, options };
    const attributeViolation = fieldReferenceFormatViolation(assembled) ?? fieldOptionsViolation(assembled);
    if (attributeViolation !== null) {
      throw new UserError(`Invalid --field spec '${spec}': ${attributeViolation}`);
    }

    let defaultValue: string | number | string[];
    if (defaultSegment === undefined || defaultSegment === '') {
      defaultValue = emptyDefaultForType(typedType);
    } else {
      const defaultViolation = fieldTextDefaultViolation({ type: typedType, options }, defaultSegment);
      if (defaultViolation !== null) {
        throw new UserError(`Invalid --field spec '${spec}': ${defaultViolation}`);
      }
      defaultValue = fieldDefaultTextToValue(typedType, defaultSegment);
    }

    return { ...assembled, defaultValue };
  }

  /**
   * Splits the type segment into the token and its parameter: the reference
   * tokens take a format id, `select` takes the `|`-separated options.
   */
  private parseTypeSegment(spec: string, typeSegment: string): { type: string; referenceFormatId: string; options: string[] } {
    const separatorIndex = typeSegment.indexOf('=');
    const token = (separatorIndex === -1 ? typeSegment : typeSegment.slice(0, separatorIndex)).trim();
    const typeViolation = fieldTypeViolation(token);
    if (typeViolation !== null) {
      throw new UserError(`Invalid --field spec '${spec}': ${typeViolation}`);
    }

    if (separatorIndex === -1) {
      return this.withoutParameter(spec, token);
    }
    const parameter = typeSegment.slice(separatorIndex + 1).trim();

    if (token === 'reference' || token === 'referenceList') {
      if (parameter.includes('|')) {
        throw new UserError(
          `Invalid --field spec '${spec}': the target format id contains a pipe (|), which the --field grammar cannot express. ${INTERACTIVE_FLOW_HINT}`
        );
      }
      if (parameter === '') {
        throw new UserError(`Invalid --field spec '${spec}': a ${token} field must name its target format through referenceFormatId (label:${token}=<formatId>)`);
      }
      return { type: token, referenceFormatId: parameter, options: [] };
    }

    const options = parameter.split('|').map((option) => option.trim());
    if (parameter === '') {
      throw new UserError(`Invalid --field spec '${spec}': a select field must list its options (select=<option>|<option>)`);
    }
    return { type: token, referenceFormatId: '', options };
  }

  /**
   * A plain token carries no parameter: the reference types require one, so
   * they are refused with the parameterized grammar spelled out.
   */
  private withoutParameter(spec: string, token: string): { type: string; referenceFormatId: string; options: string[] } {
    if (token === 'reference' || token === 'referenceList') {
      throw new UserError(
        `Invalid --field spec '${spec}': a ${token} field must name its target format through referenceFormatId (label:${token}=<formatId>)`
      );
    }
    if (token === 'select') {
      throw new UserError(
        `Invalid --field spec '${spec}': a select field must list its options (label:select=<option>|<option>)`
      );
    }
    return { type: token, referenceFormatId: '', options: [] };
  }
}
