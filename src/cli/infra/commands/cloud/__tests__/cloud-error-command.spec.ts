import { describe, expect, it, vi } from 'vitest';

import { createCloudCommandGroup } from '@/cli/infra/commands/cloud/index';

describe('walde cloud error registration', () => {
  it('registers error under cloud with its argument and options', () => {
    const deps = { credentialsProvider: {}, configLoader: { execute: vi.fn() }, projectRepository: {} };
    const group = createCloudCommandGroup({
      push: deps as never,
      api: { push: deps } as never,
      deploy: deps as never,
      error: { ...deps, presenter: { presentTaskError: vi.fn(), presentNotFound: vi.fn(), presentError: vi.fn() } } as never,
      version: deps as never,
    });

    const error = group.commands.find((command) => command.name() === 'error');
    expect(error).toBeDefined();
    expect(error?.registeredArguments.map((argument) => argument.name())).toEqual(['errorId']);
    const flags = error?.options.map((option) => option.long);
    expect(flags).toEqual(expect.arrayContaining(['--site-id', '--target', '--json']));
  });
});
