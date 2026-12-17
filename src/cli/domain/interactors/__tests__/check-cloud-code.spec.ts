import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CheckCloudCode,
  CLOUD_TYPECHECK_PUSH_FAILURE_HEADER,
  CloudCodeCheckError,
  LEGACY_STORE_ACCESS_HEADER,
  NODE_TYPES_HINT,
} from '@/cli/domain/interactors/check-cloud-code';
import type { ICloudTypeChecker } from '@/cli/domain/ports/out/cloud-type-checker';

let workspace: string;

function write(relativePath: string, content: string): void {
  const full = path.join(workspace, relativePath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

describe('CheckCloudCode', () => {
  beforeEach(() => {
    workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-check-cloud-code-'));
  });

  afterEach(() => {
    fs.rmSync(workspace, { recursive: true, force: true });
  });

  it('runs the legacy scan first and refuses before invoking the compiler when legacy syntax is found', async () => {
    write('dev/cloud/src/stores/leads.ts', [
      "import { WaldeStore } from '@walde.ai/sdk';",
      'export class LeadsStore extends WaldeStore {',
      '  static readonly read = WaldeStore.OPEN;',
      '}',
      '',
    ].join('\n'));
    write('dev/cloud/src/apis/lead-form.ts', [
      "import { WaldeApi, UseStore } from '@walde.ai/sdk';",
      'export class LeadForm extends WaldeApi<undefined, void> {',
      '  readonly stores = [UseStore(LeadsStore, UseStore.READ_WRITE)];',
      '  async handler() { MakeWaldeCloud().store(LeadsStore); }',
      '}',
      '',
    ].join('\n'));

    const check = vi.fn();
    const typeChecker: ICloudTypeChecker = { check, watch: vi.fn() };

    const caught = await new CheckCloudCode(typeChecker)
      .execute({ workspaceRoot: workspace, cloudDirectory: path.join(workspace, 'dev/cloud') })
      .catch((error: unknown) => error);

    expect(caught).toBeInstanceOf(CloudCodeCheckError);
    const err = caught as CloudCodeCheckError;
    expect(err.kind).toBe('legacy');
    expect(err.message).toContain(LEGACY_STORE_ACCESS_HEADER);
    expect(err.message).toContain('dev/cloud/src/stores/leads.ts:3: delete this line');
    expect(err.message).toContain('dev/cloud/src/apis/lead-form.ts:1: remove UseStore from this import');
    expect(err.message).toContain('dev/cloud/src/apis/lead-form.ts:3: replace the stores member with: readonly permissions = [LeadsStore.grant().read().write()];');
    expect(err.message).toContain('dev/cloud/src/apis/lead-form.ts:4: use this.cloud().store(...)');
    expect(err.message).toContain('Nothing was deployed.');
    expect(check).not.toHaveBeenCalled();
  });

  it('invokes the compiler when no legacy findings exist and passes when check succeeds', async () => {
    write('dev/cloud/src/apis/status.ts', 'export class Status {}\n');
    const check = vi.fn(async () => ({ passed: true, output: '' }));
    const typeChecker: ICloudTypeChecker = { check, watch: vi.fn() };

    await new CheckCloudCode(typeChecker).execute({
      workspaceRoot: workspace,
      cloudDirectory: path.join(workspace, 'dev/cloud'),
    });

    expect(check).toHaveBeenCalledWith({
      workspaceRoot: workspace,
      cloudDirectory: path.join(workspace, 'dev/cloud'),
    });
  });

  it('fails with indented compiler output when check reports errors', async () => {
    const compilerOutput = [
      'dev/cloud/src/apis/remove-lead.ts(18,9): error TS2684: missing permission',
      'dev/cloud/src/apis/other.ts(4,3): error TS2345: bad argument',
    ].join('\n');
    const check = vi.fn(async () => ({ passed: false, output: compilerOutput }));
    const typeChecker: ICloudTypeChecker = { check, watch: vi.fn() };

    const caught = await new CheckCloudCode(typeChecker)
      .execute({ workspaceRoot: workspace, cloudDirectory: path.join(workspace, 'dev/cloud') })
      .catch((error: unknown) => error);

    expect(caught).toBeInstanceOf(CloudCodeCheckError);
    const err = caught as CloudCodeCheckError;
    expect(err.kind).toBe('typecheck');
    expect(err.message).toBe(
      `${CLOUD_TYPECHECK_PUSH_FAILURE_HEADER}\n`
      + '  dev/cloud/src/apis/remove-lead.ts(18,9): error TS2684: missing permission\n'
      + '  dev/cloud/src/apis/other.ts(4,3): error TS2345: bad argument',
    );
    expect(err.detailLines).toEqual([
      'dev/cloud/src/apis/remove-lead.ts(18,9): error TS2684: missing permission',
      'dev/cloud/src/apis/other.ts(4,3): error TS2345: bad argument',
    ]);
  });

  it.each([
    "dev/cloud/src/tasks/env-probe.ts(1,28): error TS2307: Cannot find module 'node:crypto' or its corresponding type declarations.",
    "dev/cloud/src/tasks/qa-leak.ts(2,21): error TS2307: Cannot find module 'fs' or its corresponding type declarations.",
    "dev/cloud/src/tasks/hash.ts(3,9): error TS2580: Cannot find name 'Buffer'. Do you need to install type definitions for node?",
  ])('ends a failure that misses the Node.js type declarations with the @types/node hint: %s', async (line) => {
    const check = vi.fn(async () => ({ passed: false, output: line }));
    const typeChecker: ICloudTypeChecker = { check, watch: vi.fn() };

    const caught = await new CheckCloudCode(typeChecker)
      .execute({ workspaceRoot: workspace, cloudDirectory: path.join(workspace, 'dev/cloud') })
      .catch((error: unknown) => error) as CloudCodeCheckError;

    expect(caught.detailLines).toEqual([line, NODE_TYPES_HINT]);
    expect(caught.message.endsWith(`  ${NODE_TYPES_HINT}`)).toBe(true);
    expect(NODE_TYPES_HINT).toContain('@types/node');
  });

  it('adds no hint when the failure has nothing to do with Node.js built-ins', async () => {
    const line = "dev/cloud/src/tasks/a.ts(1,1): error TS2307: Cannot find module 'left-pad' or its corresponding type declarations.";
    const check = vi.fn(async () => ({ passed: false, output: line }));
    const typeChecker: ICloudTypeChecker = { check, watch: vi.fn() };

    const caught = await new CheckCloudCode(typeChecker)
      .execute({ workspaceRoot: workspace, cloudDirectory: path.join(workspace, 'dev/cloud') })
      .catch((error: unknown) => error) as CloudCodeCheckError;

    expect(caught.detailLines).toEqual([line]);
  });
});
