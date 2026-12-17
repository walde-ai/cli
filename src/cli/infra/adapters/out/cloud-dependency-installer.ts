import { existsSync } from 'fs';
import path from 'path';

import { UserError } from '@/cli/domain/exceptions';
import { NpmPackageInstaller } from '@/cli/infra/adapters/out/npm-package-installer';
import {
  ICloudDependencyInstaller,
  InstallCloudDependenciesInput,
} from '@/cli/domain/ports/out/cloud-dependency-installer';

export class CloudDependencyInstaller implements ICloudDependencyInstaller {
  private readonly packageInstaller = new NpmPackageInstaller();

  async install(input: InstallCloudDependenciesInput): Promise<void> {
    const packageDirectory = this.findNearestPackageDir(input.cloudDirectory);
    await this.packageInstaller.install({ packageDirectory });
  }

  private findNearestPackageDir(fromDirectory: string): string {
    let current = path.resolve(fromDirectory);
    while (true) {
      if (existsSync(path.join(current, 'package.json'))) {
        return current;
      }
      const parent = path.dirname(current);
      if (parent === current) {
        throw new UserError(
          `Cloud API directory ${fromDirectory} must live inside a package ` +
          'that declares @walde.ai/sdk as a dependency.'
        );
      }
      current = parent;
    }
  }
}
