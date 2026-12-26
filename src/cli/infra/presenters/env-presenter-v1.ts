import chalk from 'chalk';
import Table from 'cli-table3';
import type { SiteEnvironment } from '@walde.ai/sdk';

import { userLabel } from '@/cli/domain/interactors/render-unconfigured-required';
import type { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';
import type { IEnvPresenter } from '@/cli/domain/ports/presenters/i-env-presenter';

const MASKED_SECRET = '••••••••••';

/** The one action that applies values a failed propagation left behind. */
export const PROPAGATE_HINT = 'The Cloud APIs still run with older values. Apply the saved ones with: walde env propagate';

function formatKb(bytes: number): string {
  return (bytes / 1000).toFixed(1);
}

function formatLimitKb(limitBytes: number): string {
  return `${Math.round(limitBytes / 1000)} KB`;
}

export class EnvPresenterV1 implements IEnvPresenter {
  constructor(private readonly prompt: IPromptComponent) {}

  presentList(env: SiteEnvironment, siteLabel: string): void {
    console.log(`Site: ${siteLabel}`);
    console.log('');

    if (env.entries.length === 0) {
      console.log(chalk.gray('The Cloud APIs of this site declare no variables or secrets.'));
    } else {
      const table = new Table({
        head: ['NAME', 'KIND', 'VALUE', 'USED BY'].map((h) => chalk.bold(h)),
        style: { head: [], border: [] },
      });

      for (const entry of env.entries) {
        let valueCell: string;
        if (entry.configured) {
          if (entry.kind === 'secret') {
            valueCell = chalk.gray(MASKED_SECRET);
          } else {
            valueCell = entry.value.isSome() ? entry.value.value : '';
          }
        } else {
          valueCell = entry.required
            ? chalk.red('not set (required)')
            : chalk.gray('not set (optional)');
        }
        table.push([
          entry.name,
          entry.kind,
          valueCell,
          entry.usedBy.map(userLabel).join(', '),
        ]);
      }

      console.log(table.toString());
    }

    const declaredCount = env.entries.length;
    const configuredCount = env.entries.filter((e) => e.configured).length;
    const sizeText = `${formatKb(env.size.bytes)} KB of ${formatLimitKb(env.size.limit)}`;

    let stateText: string;
    if (env.propagation.state === 'APPLIED') {
      stateText = chalk.green('Changes applied');
    } else if (env.propagation.state === 'PENDING') {
      stateText = chalk.yellow('Applying changes…');
    } else {
      stateText = chalk.red('Changes not applied');
    }

    console.log('');
    console.log(`  ${declaredCount} declared · ${configuredCount} configured · ${sizeText} · ${stateText}`);
    // "Applying changes…" needs nothing from the user, including while a
    // cloud deploy runs: the deploy applies the saved values before it ends.
    // "Changes not applied" stays so until a propagation is requested.
    if (env.propagation.state === 'FAILED') {
      if (env.propagation.error !== '') {
        console.log(chalk.red(`  ${env.propagation.error}`));
      }
      console.log(chalk.yellow(`  ${PROPAGATE_HINT}`));
    }

    const missingRequired = env.entries.filter((e) => e.required && !e.configured);
    if (missingRequired.length > 0) {
      const noun = missingRequired.length === 1 ? 'entry has' : 'entries have';
      console.log('');
      console.log(chalk.yellow(`  ${missingRequired.length} required ${noun} no value:`));
      for (const entry of missingRequired) {
        console.log(`    walde env set ${entry.name}`);
      }
    }
  }

  presentSaved(kind: 'variable' | 'secret', name: string): void {
    if (kind === 'secret') {
      console.log(chalk.green(`✓ Saved secret ${name} (its value can't be shown again)`));
    } else {
      console.log(chalk.green(`✓ Saved variable ${name}`));
    }
    console.log('Changes are being applied to the Cloud APIs of this stage.');
  }

  presentDeleted(name: string): void {
    console.log(chalk.green(`✓ Deleted value of ${name}`));
    console.log('Changes are being applied to the Cloud APIs of this stage.');
  }

  presentPropagated(): void {
    console.log(chalk.green('✓ Propagation requested. Changes are being applied to the Cloud APIs of this stage.'));
  }

  presentKeyRotated(): void {
    console.log(
      chalk.green(
        '✓ The encryption key of this site was rotated. Changes are being applied to the Cloud APIs of this stage.',
      ),
    );
  }

  presentApplied(): void {
    console.log(chalk.green('✓ Changes applied.'));
  }

  presentCancelled(message: string): void {
    console.log(message);
  }

  presentError(message: string): void {
    console.error(chalk.red(message));
  }

  async promptSecretValue(name: string): Promise<string> {
    return await this.prompt.password(`Value for ${name}:`);
  }

  async confirmDelete(name: string): Promise<boolean> {
    return await this.prompt.confirm(
      `Delete the value of ${name}? The Cloud APIs that use it will no longer find it.`,
      false,
      { skipFlag: '--confirm' },
    );
  }

  async confirmRotateKey(): Promise<boolean> {
    return await this.prompt.confirm(
      'Rotate the encryption key of this site and re-encrypt all secrets?',
      false,
      { skipFlag: '--confirm' },
    );
  }
}
