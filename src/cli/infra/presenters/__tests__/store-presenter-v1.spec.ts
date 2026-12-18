import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';
import { PushPresenterV1 } from '@/cli/infra/presenters/push-presenter-v1';
import {
  StorePresenterV1,
  parseSchemaMismatchIssues,
  selectStoreTableColumns,
} from '@/cli/infra/presenters/store-presenter-v1';

function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\[[0-9;]*m/g, '');
}

describe('StorePresenterV1', () => {
  let logSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let stdoutSpy: { mock: { calls: unknown[][] }; mockRestore: () => void };
  let originalExitCode: typeof process.exitCode;
  const prompt: IPromptComponent = {
    text: vi.fn(),
    password: vi.fn(),
    confirm: vi.fn(async () => true),
    select: vi.fn(),
  };

  beforeEach(() => {
    originalExitCode = process.exitCode;
    process.exitCode = undefined;
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    process.exitCode = originalExitCode;
    logSpy.mockRestore();
    errorSpy.mockRestore();
    stdoutSpy.mockRestore();
  });

  it('selects partition key first plus at most three other top-level attributes, excluding schemaVersion', () => {
    const columns = selectStoreTableColumns(
      [
        {
          email: 'ada@example.com',
          schemaVersion: '2026-12-05',
          firstName: 'Ada',
          lastName: 'Lovelace',
          subscribedAt: '2026-12-05T10:00:00.000Z',
          extra: 'ignored',
        },
      ],
      'email',
    );
    expect(columns).toEqual(['email', 'firstName', 'lastName', 'subscribedAt']);
  });

  it('splits store/schema-mismatch into one issue per line', () => {
    expect(
      parseSchemaMismatchIssues('store/schema-mismatch: lastName (expected string); subscribedAt (required)'),
    ).toEqual(['lastName: expected string', 'subscribedAt: required']);
  });

  it('renders the stores table with approximate counts, protection and schema, and no READ or WRITE columns', () => {
    const presenter = new StorePresenterV1(prompt);
    presenter.presentStores([
      {
        name: 'contact-requests',
        tableName: 's-store-contact-requests',
        partitionKey: 'id',
        sortKey: '',
        indexes: [],
        terminationProtection: false,
        schemaVersion: '',
        schemaVersionCount: 0,
        jsonSchema: {},
        approximateItemCount: 0,
        approximateSizeBytes: 0,
        createdAt: '2026-12-05T10:00:00.000Z',
        updatedAt: '2026-12-05T10:00:00.000Z',
      },
      {
        name: 'leads',
        tableName: 's-store-leads',
        partitionKey: 'email',
        sortKey: 'subscribedAt',
        indexes: [
          { name: 'byStatus', partitionKey: 'status', sortKey: 'subscribedAt', status: 'creating' },
          { name: 'byNumber', partitionKey: 'number', sortKey: '', status: 'active' },
        ],
        terminationProtection: true,
        schemaVersion: '2026-12-05',
        schemaVersionCount: 1,
        jsonSchema: {},
        approximateItemCount: 1240,
        approximateSizeBytes: 393216,
        createdAt: '2026-12-05T10:00:00.000Z',
        updatedAt: '2026-12-05T10:00:00.000Z',
      },
    ]);

    const output = stripAnsi(String(logSpy.mock.calls[0][0]));
    expect(output).toContain('NAME');
    expect(output).toContain('PARTITION KEY');
    expect(output).toContain('SORT KEY');
    expect(output).toContain('INDEXES');
    expect(output).toContain('subscribedAt');
    expect(output).toContain('byStatus (creating), byNumber');
    expect(output).toContain('DOCUMENTS');
    expect(output).toContain('TERMINATION PROTECTION');
    expect(output).toContain('SCHEMA');
    expect(output).not.toContain('READ');
    expect(output).not.toContain('WRITE');
    expect(output).toContain('contact-requests');
    expect(output).toContain('Any');
    expect(output).toContain('leads');
    expect(output).toContain('≈ 1,240');
    expect(output).toContain('2026-12-05');
  });

  it('renders scan table with continuation command, --json verbatim, and empty search message', () => {
    const presenter = new StorePresenterV1(prompt);
    presenter.presentScanPage({
      storeName: 'leads',
      partitionKey: 'email',
      page: {
        items: [{ email: 'ada@example.com', firstName: 'Ada', lastName: 'Lovelace' }],
        nextCursor: 'abc123',
      },
      limit: 3,
      limitSpecified: true,
      search: '',
      json: false,
    });

    const lines = logSpy.mock.calls.map((c) => stripAnsi(String(c[0])));
    expect(lines[0]).toContain('EMAIL');
    expect(lines[0]).toContain('ada@example.com');
    expect(lines[2]).toBe('More documents: walde store scan leads --limit 3 --cursor abc123');

    logSpy.mockClear();
    presenter.presentScanPage({
      storeName: 'leads',
      partitionKey: 'email',
      page: { items: [], nextCursor: '' },
      limit: 50,
      limitSpecified: false,
      search: 'lamarr',
      json: false,
    });
    expect(stripAnsi(String(logSpy.mock.calls[0][0]))).toBe('No documents match "lamarr" in store \'leads\'.');
    expect(process.exitCode).toBeUndefined();

    logSpy.mockClear();
    presenter.presentScanPage({
      storeName: 'leads',
      partitionKey: 'email',
      page: { items: [{ email: 'ada@example.com' }], nextCursor: '' },
      limit: 50,
      limitSpecified: false,
      search: '',
      json: true,
    });
    expect(JSON.parse(String(logSpy.mock.calls[0][0]))).toEqual({
      items: [{ email: 'ada@example.com' }],
      nextCursor: '',
    });
  });

  it('formats schema mismatch, missing document, unknown store, and push step warning', () => {
    const presenter = new StorePresenterV1(prompt);
    presenter.presentSchemaMismatch({
      storeName: 'leads',
      schemaVersion: '2026-12-05',
      errorMessage: 'store/schema-mismatch: lastName (expected string); subscribedAt (required)',
    });
    const mismatchLines = errorSpy.mock.calls.map((c) => stripAnsi(String(c[0])));
    expect(mismatchLines).toEqual([
      "✗ The document does not match schema 2026-12-05 of store 'leads':",
      '  lastName: expected string',
      '  subscribedAt: required',
    ]);
    expect(process.exitCode).toBe(1);

    errorSpy.mockClear();
    presenter.presentDocumentNotFound({ storeName: 'leads', partitionKey: 'email', key: 'ada@example.com' });
    expect(stripAnsi(String(errorSpy.mock.calls[0][0]))).toBe(
      "No document with email 'ada@example.com' in store 'leads'.",
    );

    errorSpy.mockClear();
    presenter.presentStoreNotFound('leads');
    expect(stripAnsi(String(errorSpy.mock.calls[0][0]))).toBe("Store 'leads' does not exist on this site.");

    const pushPresenter = new PushPresenterV1();
    pushPresenter.presentStepWarning("Store 'leads': part of schema 2026-12-05 cannot be checked by the platform.");
    expect(stripAnsi(String(stdoutSpy.mock.calls[0][0]))).toBe(
      "  ! Store 'leads': part of schema 2026-12-05 cannot be checked by the platform.\n",
    );
  });
});
