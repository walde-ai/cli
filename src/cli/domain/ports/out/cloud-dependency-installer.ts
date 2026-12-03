/**
 * Input for installing the dependencies of a project's cloud package.
 *
 * `cloudDirectory` is any directory inside the cloud package — the package
 * root (e.g. `dev/cloud`) or a subdirectory of it (e.g. `dev/cloud/src/apis`).
 * The installer resolves the nearest enclosing `package.json` and installs
 * its dependencies.
 */
export interface InstallCloudDependenciesInput {
  cloudDirectory: string;
}

export interface ICloudDependencyInstaller {
  install(input: InstallCloudDependenciesInput): Promise<void>;
}
