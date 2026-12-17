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

  it('prints the default-pool rule only when the workspace breaks it', async () => {
    await new CommandUserPoolCreate().execute({ name: 'Users', default: false, targetPath: workspaceDir });
    logs = [];

    // Two pools, neither declares the default: the rule is printed.
    await new CommandUserPoolCreate().execute({ name: 'Staff', default: false, targetPath: workspaceDir });
    expect(logs[3]).toBe(
      "With two or more user pools, exactly one sets 'static readonly default = true', and none does yet; walde dev and walde push stop until exactly one does. Pool files: dev/cloud/src/user-pools/staff.ts, dev/cloud/src/user-pools/users.ts.",
    );

    // --default while no other pool declares it: nothing to remove, no advice.
    logs = [];
    await new CommandUserPoolCreate().execute({ name: 'Partners', default: true, targetPath: workspaceDir });
    expect(logs).toHaveLength(3);

    // One other pool declares the default: a new pool without --default is fine.
    logs = [];
    await new CommandUserPoolCreate().execute({ name: 'Guests', default: false, targetPath: workspaceDir });
    expect(logs).toHaveLength(3);

    // --default while another pool declares it: the advice names that file.
    logs = [];
    await new CommandUserPoolCreate().execute({ name: 'Admins', default: true, targetPath: workspaceDir });
    expect(logs[3]).toBe(
      "Exactly one user pool may set 'static readonly default = true'; remove it from dev/cloud/src/user-pools/partners.ts or from the new pool file.",
    );
  });

  it('refuses an existing pool file', async () => {
    await new CommandUserPoolCreate().execute({ name: 'Users', default: false, targetPath: workspaceDir });
    await expect(
      new CommandUserPoolCreate().execute({ name: 'UsersUserPool', default: false, targetPath: workspaceDir }),
    ).rejects.toThrow(/already exists/);
  });
});
