import { describe, expect, it, vi } from 'vitest';

import { DefaultPresenterConfig } from '@/cli/infra/presenters/default-presenter-config';
import { ProjectPresenterV1 } from '@/cli/infra/presenters/project-presenter-v1';

describe('ProjectPresenterV1 requestDeleteConfirmation', () => {
  it('names the change and deployment history, which nothing brings back', async () => {
    const confirm = vi.fn(async () => true);
    const presenter = new ProjectPresenterV1({ start: vi.fn(), stop: vi.fn(), succeed: vi.fn(), fail: vi.fn() }, { text: vi.fn(), select: vi.fn(), confirm, password: vi.fn() }, DefaultPresenterConfig);

    await expect(presenter.requestDeleteConfirmation('project-1')).resolves.toBe(true);

    const question = 'Are you sure you want to delete project project-1 with its change and deployment history? This cannot be undone.';
    expect(confirm).toHaveBeenCalledWith(question, false, { skipFlag: '--confirm' });
  });
});
