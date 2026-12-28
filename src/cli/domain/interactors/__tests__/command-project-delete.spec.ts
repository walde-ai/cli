import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MakeWaldeAdmin, WaldeNetworkError, err, ok } from '@walde.ai/sdk';
import type { CredentialsProvider, Result } from '@walde.ai/sdk';

import { CommandProjectDelete } from '@/cli/domain/interactors/command-project-delete';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IProjectPresenter } from '@/cli/domain/ports/presenters/i-project-presenter';

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
}));

async function deleteWith(answer: Result<unknown, Error>) {
  const call = vi.fn(() => ({ resolve: async () => answer }));
  vi.mocked(MakeWaldeAdmin).mockReturnValue({ api: () => ({ call }) } as never);
  const presenter = {
    startProjectDeletion: vi.fn(), stopProjectDeletion: vi.fn(), presentProjectDeleted: vi.fn(), presentProjectDeletionError: vi.fn(),
  };
  const configLoader = { execute: async () => ({ settings: {} }) } as unknown as ILoadConfig;
  await new CommandProjectDelete({} as CredentialsProvider, presenter as unknown as IProjectPresenter, configLoader).execute('project-1', { confirm: true });
  return { call, presenter };
}

function refusal(response: unknown): Error {
  return new WaldeNetworkError('HTTP 409: Conflict for https://api.walde.test', new Error('HTTP 409'), { statusCode: 409, response });
}

describe('CommandProjectDelete', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('deletes the project and says so', async () => {
    const { call, presenter } = await deleteWith(ok({}));

    expect(call).toHaveBeenCalledWith({ method: 'DELETE', endpoint: '/v1/projects/project-1' });
    expect(presenter.presentProjectDeleted).toHaveBeenCalledWith('project-1');
    expect(presenter.presentProjectDeletionError).not.toHaveBeenCalled();
  });

  it('shows why the API refused, such as a deployment in progress', async () => {
    const { presenter } = await deleteWith(err(refusal({ metadata: { error: "Project 'project-1' cannot be deleted while a deployment is in progress (1)." } })));

    expect(presenter.presentProjectDeletionError.mock.calls).toEqual([["Project 'project-1' cannot be deleted while a deployment is in progress (1)."]]);
    expect(presenter.presentProjectDeleted).not.toHaveBeenCalled();
  });

  it.each([null, {}, { metadata: { error: '' } }])('shows the error itself when the API gave no reason: %j', async (response) => {
    const { presenter } = await deleteWith(err(refusal(response)));

    expect(presenter.presentProjectDeletionError).toHaveBeenCalledWith(expect.stringContaining('HTTP 409: Conflict'));
  });
});
