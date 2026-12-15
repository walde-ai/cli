import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CommandStoreCreate } from '@/cli/domain/interactors/command-store-create';
import { UserError } from '@/cli/domain/exceptions';

/**
 * `walde store create` delegates the whole file operation to the SDK chain
 * and prints three lines: the created store, its file and its class. These
 * run against the built SDK in a temporary workspace.
 */

let workspaceDir: string;

function printedLines(): string[] {
  return vi.mocked(console.log).mock.calls.map((call) => String(call[0]));
}

describe('CommandStoreCreate', () => {
  beforeEach(() => {
    workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-command-store-create-'));
    fs.writeFileSync(path.join(workspaceDir, 'walde.json'), JSON.stringify({ apiVersion: '2026-04-14', projectId: 'p', ui: { buildCommand: null, workingDirectory: './dev/ui', distFolder: 'dist' } }));
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(workspaceDir, { recursive: true, force: true });
  });

  it('scaffolds through the SDK chain and prints the store, the file and the class', async () => {
    await new CommandStoreCreate().execute({ name: 'Leads', targetPath: workspaceDir });

    expect(printedLines()).toEqual([
      "✓ Created store 'Leads'",
      '  Store: dev/cloud/src/stores/leads.ts',
      '  Class: LeadsStore',
    ]);
    expect(fs.readFileSync(path.join(workspaceDir, 'dev/cloud/src/stores/leads.ts'), 'utf8')).toContain('export class LeadsStore extends WaldeStore {}');
  });

  it('names the class with the suffix when the given name carries it', async () => {
    await new CommandStoreCreate().execute({ name: 'ContactRequestsStore', targetPath: workspaceDir });

    expect(printedLines()).toEqual([
      "✓ Created store 'ContactRequestsStore'",
      '  Store: dev/cloud/src/stores/contact-requests.ts',
      '  Class: ContactRequestsStore',
    ]);
  });

  it('surfaces the SDK error side as a UserError naming the file', async () => {
    await new CommandStoreCreate().execute({ name: 'Leads', targetPath: workspaceDir });

    await expect(new CommandStoreCreate().execute({ name: 'LeadsStore', targetPath: workspaceDir }))
      .rejects.toThrow(UserError);
    await expect(new CommandStoreCreate().execute({ name: 'LeadsStore', targetPath: workspaceDir }))
      .rejects.toThrow('dev/cloud/src/stores/leads.ts');
  });

  it('refuses a name that is not a store name', async () => {
    await expect(new CommandStoreCreate().execute({ name: 'leads', targetPath: workspaceDir })).rejects.toThrow(/--name/);
    expect(fs.existsSync(path.join(workspaceDir, 'dev'))).toBe(false);
  });

  it('resolves the nearest workspace root when no target path is given', async () => {
    const previousCwd = process.cwd();
    process.chdir(workspaceDir);
    try {
      await new CommandStoreCreate().execute({ name: 'Notes' });
    } finally {
      process.chdir(previousCwd);
    }

    expect(fs.existsSync(path.join(workspaceDir, 'dev/cloud/src/stores/notes.ts'))).toBe(true);
  });

  it('fails with the workspace guidance outside a workspace', async () => {
    const previousCwd = process.cwd();
    process.chdir(os.tmpdir());
    try {
      await expect(new CommandStoreCreate().execute({ name: 'Orphan' })).rejects.toThrow(/walde\.json/);
    } finally {
      process.chdir(previousCwd);
    }
  });
});
