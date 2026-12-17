/**
 * Input for installing the npm dependencies of one package.
 *
 * `packageDirectory` is the directory holding the package's `package.json`
 * (for example `dev/ui` or `dev/cloud` of a workspace).
 */
export interface InstallPackageInput {
  packageDirectory: string;
}

/**
 * Installs the dependencies of a workspace package. `walde init` uses it to
 * leave a fresh scaffold ready for `walde dev` and `walde push`.
 */
export interface IPackageInstaller {
  install(input: InstallPackageInput): Promise<void>;
}
