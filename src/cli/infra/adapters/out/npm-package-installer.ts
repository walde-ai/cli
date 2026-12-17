import { execSync } from 'child_process';
import { existsSync } from 'fs';
import path from 'path';

import { commandFailureError } from '@/cli/domain/utils/command-failure';
import { IPackageInstaller, InstallPackageInput } from '@/cli/domain/ports/out/package-installer';

/**
 * Picks the npm command that installs a package: `npm ci` when a
 * `package-lock.json` pins the tree, `npm install` otherwise.
 */
export function npmInstallCommand(packageDirectory: string): string {
  return existsSync(path.join(packageDirectory, 'package-lock.json')) ? 'npm ci' : 'npm install';
}

export class NpmPackageInstaller implements IPackageInstaller {
  async install(input: InstallPackageInput): Promise<void> {
    const command = npmInstallCommand(input.packageDirectory);
    try {
      execSync(command, {
        cwd: input.packageDirectory,
        stdio: 'pipe',
      });
    } catch (error) {
      throw commandFailureError(error, command);
    }
  }
}
