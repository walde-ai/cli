import { describe, it, expect, vi, afterEach } from 'vitest';

import { PushPresenterV1 } from '@/cli/infra/presenters/push-presenter-v1';

/**
 * #1953: the push's notice before its deploy arrives while "Pushing cloud
 * code..." runs; it goes below the label, and the label is written again.
 */
describe('PushPresenterV1 presentStepWarning', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function output(run: (presenter: PushPresenterV1) => void): string {
    const chunks: string[] = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => { chunks.push(String(chunk)); return true; });
    run(new PushPresenterV1());
    // eslint-disable-next-line no-control-regex
    return chunks.join('').replace(/\u001b\[[0-9;]*m/g, '');
  }

  it('writes a warning heard during a step below its label, then the label again for the outcome to rewrite', () => {
    const out = output((presenter) => {
      presenter.startStep('Pushing cloud code...');
      presenter.presentStepWarning('This push declares 1 required entry');
      presenter.completeStep(1000);
    });
    expect(out).toBe('Pushing cloud code...\n  ! This push declares 1 required entry\nPushing cloud code...\r✓ Pushing cloud code... (1.000s)\n');
  });

  it('writes a warning between steps on its own line', () => {
    const out = output((presenter) => {
      presenter.startStep('Pushing cloud code...');
      presenter.completeStep(1000);
      presenter.presentStepWarning('1 required entry has no value');
    });
    expect(out).toBe('Pushing cloud code...\r✓ Pushing cloud code... (1.000s)\n  ! 1 required entry has no value\n');
  });
});
