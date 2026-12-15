import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CommandUserPoolCreate } from '@/cli/domain/interactors/command-user-pool-create';

describe('CommandUserPoolCreate', () => {
  let workspaceDir: string;
  let logs: string[];

  beforeEach(() => {
    workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-cli-user-pool-create-'));
    fs.writeFileSync(path.join(workspaceDir, 'walde.json'), JSON.stringify({ projectId: 'p-1', ui: { workingDirectory: 'dev/ui', distFolder: 'dist', buildCommand: null } }));
    logs = [];
    vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(' '));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(workspaceDir, { recursive: true, force: true });
  });

  it('scaffolds the first user pool and prints the three lines without a multi-pool warning', async () => {
    await new CommandUserPoolCreate().execute({
      name: 'Users',
      default: false,
      targetPath: workspaceDir,
    });

    expect(logs).toEqual([
      "Created user pool 'Users'",
      '  User pool: dev/cloud/src/user-pools/users.ts',
      '  Class: UsersUserPool',
    ]);
    expect(fs.existsSync(path.join(workspaceDir, 'dev/cloud/src/user-pools/users.ts'))).toBe(true);
    expect(fs.existsSync(path.join(workspaceDir, 'dev/cloud/src/walde-user-pool-registry.ts'))).toBe(true);
    expect(fs.existsSync(path.join(workspaceDir, 'dev/ui/types/walde-cloud-api/index.d.ts'))).toBe(true);
  });

  it('prints the multi-pool default instructions on a second pool without --default and with --default', async () => {
    await new CommandUserPoolCreate().execute({ name: 'Users', default: false, targetPath: workspaceDir });
    logs = [];

    await new CommandUserPoolCreate().execute({ name: 'Staff', default: false, targetPath: workspaceDir });
    expect(logs[3]).toBe(
      "With two or more user pools, exactly one sets 'static readonly default = true'; walde dev and walde push stop until one does. Pool files: dev/cloud/src/user-pools/staff.ts, dev/cloud/src/user-pools/users.ts.",
    );

    logs = [];
    await new CommandUserPoolCreate().execute({ name: 'Partners', default: true, targetPath: workspaceDir });
    expect(logs[3]).toBe(
      "Exactly one user pool may set 'static readonly default = true'; remove it from any other pool file.",
    );
  });

  it('refuses an existing pool file', async () => {
    await new CommandUserPoolCreate().execute({ name: 'Users', default: false, targetPath: workspaceDir });
    await expect(
      new CommandUserPoolCreate().execute({ name: 'UsersUserPool', default: false, targetPath: workspaceDir }),
    ).rejects.toThrow(/already exists/);
  });
});
