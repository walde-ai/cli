import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { IProgressComponent } from '@/cli/domain/ports/presenters/components/i-progress-component';
import type { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';
import type { ISpinnerComponent } from '@/cli/domain/ports/presenters/components/i-spinner-component';
import { AssetPresenterV1 } from '@/cli/infra/presenters/asset-presenter-v1';
import { BriefPresenterV1 } from '@/cli/infra/presenters/brief-presenter-v1';
import { CachePresenterV1 } from '@/cli/infra/presenters/cache-presenter-v1';
import { CredentialsPresenterV1 } from '@/cli/infra/presenters/credentials-presenter-v1';
import { DefaultPresenterConfig } from '@/cli/infra/presenters/default-presenter-config';
import { KnowledgeBasePresenterV1 } from '@/cli/infra/presenters/knowledge-base-presenter-v1';
import { UiPresenterV1 } from '@/cli/infra/presenters/ui-presenter-v1';

const spinner: ISpinnerComponent = { start: vi.fn(), stop: vi.fn(), succeed: vi.fn(), fail: vi.fn() };
const progress: IProgressComponent = { start: vi.fn(), update: vi.fn(), stop: vi.fn() };
const prompt: IPromptComponent = { text: vi.fn(), password: vi.fn(), select: vi.fn(), confirm: vi.fn() };

// A failure a presenter reports without throwing must still fail the command.
describe('presenters that report a failure set exit code 1', () => {
  let originalExitCode: typeof process.exitCode;
  let errors: string[];

  beforeEach(() => {
    originalExitCode = process.exitCode;
    process.exitCode = undefined;
    errors = [];
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errors.push(args.map(String).join(' '));
    });
  });

  afterEach(() => {
    process.exitCode = originalExitCode;
    vi.restoreAllMocks();
  });

  const reporters: Array<[string, () => void]> = [
    ['UiPresenterV1.showError', () => new UiPresenterV1(spinner, progress, DefaultPresenterConfig).showError('boom')],
    ['AssetPresenterV1.showError', () => new AssetPresenterV1(spinner, progress, prompt, DefaultPresenterConfig).showError('boom')],
    ['CachePresenterV1.showError', () => new CachePresenterV1(spinner, DefaultPresenterConfig).showError('boom')],
    ['BriefPresenterV1.showError', () => new BriefPresenterV1(spinner, prompt, DefaultPresenterConfig).showError('boom')],
    ['KnowledgeBasePresenterV1.showError', () => new KnowledgeBasePresenterV1(spinner, DefaultPresenterConfig).showError('boom')],
    ['CredentialsPresenterV1.showRefreshError', () => new CredentialsPresenterV1(spinner).showRefreshError('boom')],
  ];

  it.each(reporters)('%s prints to stderr and sets exit code 1', (_name, report) => {
    report();
    expect(process.exitCode).toBe(1);
    expect(errors.join('\n')).toContain('boom');
  });

  it('CredentialsPresenterV1.displayNoCredentials prints to stderr and sets exit code 1', () => {
    new CredentialsPresenterV1(spinner).displayNoCredentials('walde login');
    expect(process.exitCode).toBe(1);
    expect(errors.join('\n')).toContain('No credentials found');
  });

  it('upload summaries with failed files set exit code 1, and complete ones do not', () => {
    new UiPresenterV1(spinner, progress, DefaultPresenterConfig).showUploadSummary(3, 0);
    new AssetPresenterV1(spinner, progress, prompt, DefaultPresenterConfig).showUploadSummary(3, 0);
    expect(process.exitCode).toBeUndefined();

    new UiPresenterV1(spinner, progress, DefaultPresenterConfig).showUploadSummary(2, 1);
    expect(process.exitCode).toBe(1);

    process.exitCode = undefined;
    new AssetPresenterV1(spinner, progress, prompt, DefaultPresenterConfig).showUploadSummary(2, 1);
    expect(process.exitCode).toBe(1);
  });
});
