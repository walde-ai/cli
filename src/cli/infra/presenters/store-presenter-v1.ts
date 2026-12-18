import Table from 'cli-table3';

import type { SiteStoreDocument, SiteStoreSummary } from '@walde.ai/sdk';

import type { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';
import type { IStorePresenter, PresentStoreScanInput } from '@/cli/domain/ports/presenters/i-store-presenter';
import { CliTheme } from './cli-theme';

const SCHEMA_MISMATCH_PREFIX = 'store/schema-mismatch:';
const MAX_EXTRA_COLUMNS = 3;

const BORDERLESS_TABLE_CHARS = {
  top: '',
  'top-mid': '',
  'top-left': '',
  'top-right': '',
  bottom: '',
  'bottom-mid': '',
  'bottom-left': '',
  'bottom-right': '',
  left: '',
  'left-mid': '',
  mid: '',
  'mid-mid': '',
  right: '',
  'right-mid': '',
  middle: ' ',
};

export function selectStoreTableColumns(
  items: readonly SiteStoreDocument[],
  partitionKey: string,
): string[] {
  const extras: string[] = [];
  const seen = new Set<string>([partitionKey, 'schemaVersion']);

  for (const item of items) {
    for (const key of Object.keys(item)) {
      if (!seen.has(key)) {
        seen.add(key);
        extras.push(key);
        if (extras.length >= MAX_EXTRA_COLUMNS) {
          return [partitionKey, ...extras];
        }
      }
    }
  }
  return [partitionKey, ...extras];
}

export function formatStoreCell(value: unknown): string {
  if (value === undefined) {
    return CliTheme.soft('—');
  }
  if (typeof value === 'string') {
    return CliTheme.body(value);
  }
  return CliTheme.body(JSON.stringify(value));
}

export function parseSchemaMismatchIssues(errorMessage: string): string[] {
  const raw = errorMessage.startsWith(SCHEMA_MISMATCH_PREFIX)
    ? errorMessage.slice(SCHEMA_MISMATCH_PREFIX.length).trim()
    : errorMessage.trim();
  if (raw === '') {
    return [];
  }
  return raw.split('; ').map((segment): string => {
    const match = /^(.+?)\s+\((.+)\)$/.exec(segment);
    if (match) {
      return `${match[1]}: ${match[2]}`;
    }
    return segment;
  });
}

/** The SORT KEY cell of `walde store list`: the attribute, or a dash for none. */
export function formatStoreSortKey(store: Pick<SiteStoreSummary, 'sortKey'>): string {
  return store.sortKey !== undefined && store.sortKey !== '' ? store.sortKey : '-';
}

/**
 * The INDEXES cell of `walde store list`: the index names, comma-separated,
 * each followed by `(creating)` while DynamoDB builds it, or a dash for none.
 */
export function formatStoreIndexes(store: Pick<SiteStoreSummary, 'indexes'>): string {
  const indexes = store.indexes ?? [];
  if (indexes.length === 0) {
    return '-';
  }
  return indexes
    .map((index): string => (index.status === 'creating' ? `${index.name} (creating)` : index.name))
    .join(', ');
}

function formatApproximateCount(count: number): string {
  if (count === 0) {
    return '0';
  }
  return `≈ ${count.toLocaleString('en-US')}`;
}

export class StorePresenterV1 implements IStorePresenter {
  constructor(private readonly prompt: IPromptComponent) {}

  public presentStores(stores: readonly SiteStoreSummary[]): void {
    if (stores.length === 0) {
      console.log(CliTheme.soft('No stores found.'));
      return;
    }

    const table = new Table({
      head: [
        CliTheme.accent('NAME'),
        CliTheme.accent('PARTITION KEY'),
        CliTheme.accent('SORT KEY'),
        CliTheme.accent('INDEXES'),
        CliTheme.accent('DOCUMENTS'),
        CliTheme.accent('TERMINATION PROTECTION'),
        CliTheme.accent('SCHEMA'),
      ],
      style: {
        head: [],
        border: [],
        'padding-left': 0,
        'padding-right': 2,
      },
      chars: BORDERLESS_TABLE_CHARS,
    });

    for (const store of stores) {
      table.push([
        CliTheme.body(store.name),
        CliTheme.body(store.partitionKey),
        CliTheme.body(formatStoreSortKey(store)),
        CliTheme.body(formatStoreIndexes(store)),
        CliTheme.body(formatApproximateCount(store.approximateItemCount)),
        CliTheme.body(store.terminationProtection ? 'Enabled' : 'Disabled'),
        CliTheme.body(store.schemaVersion !== '' ? store.schemaVersion : 'Any'),
      ]);
    }

    console.log(table.toString());
  }

  public presentScanPage(input: PresentStoreScanInput): void {
    if (input.json) {
      console.log(JSON.stringify({ items: input.page.items, nextCursor: input.page.nextCursor }, null, 2));
      return;
    }

    if (input.page.items.length === 0 && input.page.nextCursor === '') {
      if (input.search !== '') {
        console.log(CliTheme.soft(`No documents match "${input.search}" in store '${input.storeName}'.`));
      } else {
        console.log(CliTheme.soft(`No documents in store '${input.storeName}'.`));
      }
      return;
    }

    const columns = selectStoreTableColumns(input.page.items, input.partitionKey);
    const table = new Table({
      head: columns.map((column): string => CliTheme.accent(column.toUpperCase())),
      style: {
        head: [],
        border: [],
        'padding-left': 0,
        'padding-right': 2,
      },
      chars: BORDERLESS_TABLE_CHARS,
    });

    for (const item of input.page.items) {
      table.push(columns.map((column): string => formatStoreCell(item[column])));
    }

    console.log(table.toString());

    if (input.page.nextCursor !== '') {
      const commandParts = ['walde', 'store', 'scan', input.storeName];
      if (input.limitSpecified) {
        commandParts.push('--limit', String(input.limit));
      }
      if (input.search !== '') {
        commandParts.push('--search', input.search.includes(' ') ? JSON.stringify(input.search) : input.search);
      }
      commandParts.push('--cursor', input.page.nextCursor);
      console.log('');
      console.log(CliTheme.soft(`More documents: ${commandParts.join(' ')}`));
    }
  }

  public presentDocument(document: SiteStoreDocument): void {
    console.log(JSON.stringify(document, null, 2));
  }

  public presentDocumentNotFound(input: { storeName: string; partitionKey: string; key: string }): void {
    console.error(CliTheme.error(`No document with ${input.partitionKey} '${input.key}' in store '${input.storeName}'.`));
    process.exitCode = 1;
  }

  public presentDocumentSaved(input: { storeName: string; keyValue: string }): void {
    console.log(CliTheme.accent(`✓ Saved ${input.keyValue} in store '${input.storeName}'`));
  }

  public presentSchemaMismatch(input: { storeName: string; schemaVersion: string; errorMessage: string }): void {
    const versionPart = input.schemaVersion !== '' ? ` ${input.schemaVersion}` : '';
    console.error(CliTheme.error(`✗ The document does not match schema${versionPart} of store '${input.storeName}':`));
    for (const issue of parseSchemaMismatchIssues(input.errorMessage)) {
      console.error(CliTheme.body(`  ${issue}`));
    }
    process.exitCode = 1;
  }

  public async requestDeleteConfirmation(input: { storeName: string; keyValue: string }): Promise<boolean> {
    return await this.prompt.confirm(
      `Permanently delete ${input.keyValue} from store '${input.storeName}'?`,
      false,
      { skipFlag: '--confirm' },
    );
  }

  public presentDocumentDeleted(input: { storeName: string; keyValue: string }): void {
    console.log(CliTheme.accent(`✓ Deleted ${input.keyValue} from store '${input.storeName}'`));
  }

  public presentDeletionCancelled(): void {
    console.log(CliTheme.soft('Deletion cancelled.'));
  }

  public presentStoreNotFound(storeName: string): void {
    console.error(CliTheme.error(`Store '${storeName}' does not exist on this site.`));
    process.exitCode = 1;
  }

  public presentError(message: string): void {
    console.error(CliTheme.error(`✗ Error: ${message}`));
    process.exitCode = 1;
  }
}
