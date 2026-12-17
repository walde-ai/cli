import { ProjectWorkspaceConfig } from '@walde.ai/sdk';
import { IWorkspacePresenter } from '@/cli/domain/ports/presenters/i-workspace-presenter';
import { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';
import { PresenterConfig } from '@/cli/domain/ports/presenters/presenter-config';

/**
 * Workspace presenter implementation for `walde init`.
 */
export class WorkspacePresenterV1 implements IWorkspacePresenter {
  constructor(
    private readonly prompt: IPromptComponent,
    private readonly config: PresenterConfig
  ) {}

  public async confirmInit(targetPath: string): Promise<boolean> {
    console.log('\nWorkspace path:');
    console.log(`  ${targetPath}`);
    console.log();
    return this.prompt.confirm('Initialize workspace with this configuration?', true, { skipFlag: '--confirm' });
  }

  public async requestBuildCommand(defaultValue: string): Promise<string> {
    const result = await this.prompt.text(`Build command (${defaultValue}):`, { flag: '--confirm' });
    return result || defaultValue;
  }

  public async requestWorkingDirectory(defaultValue: string): Promise<string> {
    const result = await this.prompt.text(`Working directory (${defaultValue}):`, { flag: '--confirm' });
    return result || defaultValue;
  }

  public async requestDistFolder(defaultValue: string): Promise<string> {
    const result = await this.prompt.text(`Dist folder (${defaultValue}):`, { flag: '--confirm' });
    return result || defaultValue;
  }

  public presentInitSummary(config: ProjectWorkspaceConfig): void {
    console.log('\nWorkspace configuration:');
    console.log(`  Project ID: ${config.projectId}`);
    console.log(`  Build command: ${config.ui.buildCommand ?? '(none)'}`);
    console.log(`  Working directory: ${config.ui.workingDirectory}`);
    console.log(`  Dist folder: ${config.ui.distFolder}`);
    console.log();
  }

  public presentInstallStart(packagePath: string): void {
    console.log(`Installing dependencies in ${packagePath}...`);
  }

  public presentInstallSuccess(packagePath: string): void {
    console.log(`✓ Installed dependencies in ${packagePath}`);
  }

  public presentInstallFailure(packagePath: string, message: string): void {
    console.warn(`✗ Could not install dependencies in ${packagePath}: ${message}`);
  }

  public presentInstallSkipped(packagePaths: readonly string[]): void {
    if (packagePaths.length === 0) {
      return;
    }
    console.log(`Skipped installing dependencies. Run \`npm install\` in ${packagePaths.join(' and ')} before \`walde dev\`.`);
  }
}
