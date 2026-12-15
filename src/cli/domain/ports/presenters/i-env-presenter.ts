import type { SiteEnvironment } from '@walde.ai/sdk';

export interface IEnvPresenter {
  presentList(env: SiteEnvironment, siteLabel: string): void;
  presentSaved(kind: 'variable' | 'secret', name: string): void;
  presentDeleted(name: string): void;
  presentPropagated(): void;
  presentKeyRotated(): void;
  presentApplied(): void;
  presentCancelled(message: string): void;
  presentError(message: string): void;
  promptSecretValue(name: string): Promise<string>;
  confirmDelete(name: string): Promise<boolean>;
  confirmRotateKey(): Promise<boolean>;
}
