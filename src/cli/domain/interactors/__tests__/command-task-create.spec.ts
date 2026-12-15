import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CommandApiCreate } from '@/cli/domain/interactors/command-api-create';
import { CommandTaskCreate } from '@/cli/domain/interactors/command-task-create';
import { UserError } from '@/cli/domain/exceptions';

let workspaceDir: string;

function printedLines(): string[] {
  return vi.mocked(console.log).mock.calls.map((call) => String(call[0]));
}

describe('CommandTaskCreate and CommandApiCreate', () => {
  beforeEach(() => {
    workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-command-task-create-'));
    fs.writeFileSync(
      path.join(workspaceDir, 'walde.json'),
      JSON.stringify({ apiVersion: '2026-04-14', projectId: 'p', ui: { buildCommand: null, workingDirectory: './dev/ui', distFolder: 'dist' } }),
    );
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(workspaceDir, { recursive: true, force: true });
  });

  it('walde task create --name ContactForm --kind api scaffolds into dev/cloud/src/tasks/ and prints the expected summary', async () => {
    await new CommandTaskCreate().execute({ name: 'ContactForm', kind: 'api', targetPath: workspaceDir });

    expect(printedLines()).toEqual([
      "Created task 'ContactForm' (kind: api)",
      '  Task:      dev/cloud/src/tasks/contact-form.ts',
      '  Contracts: dev/cloud/src/contracts/contact-form.ts',
      '  Registry updated with key: contactForm',
    ]);
    expect(fs.existsSync(path.join(workspaceDir, 'dev/cloud/src/tasks/contact-form.ts'))).toBe(true);
    expect(fs.existsSync(path.join(workspaceDir, 'dev/cloud/src/contracts/contact-form.ts'))).toBe(true);
    expect(fs.readFileSync(path.join(workspaceDir, 'dev/ui/types/walde-cloud-api/index.d.ts'), 'utf8')).toContain('contactForm');
  });

  it('refuses unsupported task kinds before touching disk, listing supported kinds', async () => {
    await expect(
      new CommandTaskCreate().execute({ name: 'DailyDigest', kind: 'schedule', targetPath: workspaceDir }),
    ).rejects.toThrow(UserError);
    await expect(
      new CommandTaskCreate().execute({ name: 'DailyDigest', kind: 'task', targetPath: workspaceDir }),
    ).rejects.toThrow(/Supported kinds: api/);
    expect(fs.existsSync(path.join(workspaceDir, 'dev'))).toBe(false);
  });

  it('CommandApiCreate writes to apis/ when apis/ exists and tasks/ does not, and to tasks/ otherwise', async () => {
    // Fresh workspace -> dev/cloud/src/tasks/
    await new CommandApiCreate().execute({ name: 'GreetApi', targetPath: workspaceDir });
    expect(fs.existsSync(path.join(workspaceDir, 'dev/cloud/src/tasks/greet-api.ts'))).toBe(true);
    expect(printedLines()).toContain('  Handler:   dev/cloud/src/tasks/greet-api.ts');

    // Legacy workspace with apis/ and no tasks/ -> dev/cloud/src/apis/
    const legacyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-command-api-legacy-'));
    try {
      fs.mkdirSync(path.join(legacyDir, 'dev/cloud/src/apis'), { recursive: true });
      vi.mocked(console.log).mockClear();
      await new CommandApiCreate().execute({ name: 'StatusApi', targetPath: legacyDir });
      expect(fs.existsSync(path.join(legacyDir, 'dev/cloud/src/apis/status-api.ts'))).toBe(true);
      expect(printedLines()).toContain('  Handler:   dev/cloud/src/apis/status-api.ts');
    } finally {
      fs.rmSync(legacyDir, { recursive: true, force: true });
    }
  });
});
