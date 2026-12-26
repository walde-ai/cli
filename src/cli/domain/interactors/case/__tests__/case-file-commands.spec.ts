import { describe, expect, it } from 'vitest';
import { WaldeCaseError, WaldeLocalError, WaldeNetworkError, WaldeValidationError, type CaseChainDependencies, type WaldeCaseFile } from '@walde.ai/sdk';

import type { PresentCaseFilesInput } from '@/cli/domain/ports/presenters/i-case-presenter';

import { CommandCaseFileAdd } from '../command-case-file-add';
import { CommandCaseFileGet } from '../command-case-file-get';
import { CommandCaseFileList } from '../command-case-file-list';
import { SITE, setupCaseCommand } from './case-command-fakes';

const ADDRESS = { siteId: SITE, case: '1042' };
const FILE: WaldeCaseFile = {
  id: '9f2c4be1a07d43d6b8e5f1c20a7734de',
  name: 'Rechnung.pdf',
  contentType: 'application/pdf',
  sizeBytes: 183204,
  attachedAt: '2026-12-27T09:14:00.000Z',
  author: { kind: 'user', user: { scope: 'walde', userId: 'u-giulia' }, name: 'Giulia Rossi' },
};

/** A transfer that records what it receives, and answers or fails. */
function transfer<T>(answer: T | Error): { readonly received: unknown[]; readonly execute: (input: unknown) => Promise<T> } {
  const received: unknown[] = [];
  return {
    received,
    execute: async (input) => {
      received.push(input);
      if (answer instanceof Error) {
        throw answer;
      }
      return answer;
    },
  };
}

describe('walde case file list', () => {
  it('lists the files, and names the people they were attached for', async () => {
    const user = { scope: 'pool', pool: 'customers', userId: 'u-1' } as const;
    const files = [FILE, { ...FILE, author: { kind: 'cloud-api', task: 'uploads', onBehalfOf: user } as const }];
    const setup = setupCaseCommand({ files: { items: files } });
    await new CommandCaseFileList(setup.command, setup.presenter).execute({ case: '1042', json: false });

    expect(setup.requests).toEqual([['1042', 'files', {}]]);
    expect(setup.output).toEqual([['presentCaseFiles', expect.objectContaining({ name: '#1042', files })]]);
    expect((setup.output[0][1] as PresentCaseFilesInput).nameOf(user)).toBe('customers:u-1');
  });

  it('prints them as JSON', async () => {
    const setup = setupCaseCommand({ files: { items: [FILE] } });
    await new CommandCaseFileList(setup.command, setup.presenter).execute({ case: '1042', json: true });
    expect(setup.output).toEqual([['presentJson', { items: [FILE] }]]);
  });
});

describe('walde case file get', () => {
  const get = async (downloadFile: CaseChainDependencies['downloadFile'], out?: string): Promise<ReturnType<typeof setupCaseCommand>> => {
    const setup = setupCaseCommand({ 'open-file': { file: FILE, target: { url: 'https://storage/secret', expiresAt: '' } } }, { downloadFile });
    await new CommandCaseFileGet(setup.command, setup.presenter).execute({ case: '1042', fileId: FILE.id, out });
    return setup;
  };

  it('prints the record of the file without --out, and not the address that saves it', async () => {
    const download = transfer({ file: FILE, destPath: '' });
    expect((await get(download)).output).toEqual([['presentJson', FILE]]);
    expect(download.received).toEqual([]);
  });

  it('saves the file at the path that the caller chose', async () => {
    const download = transfer({ file: FILE, destPath: './rechnung.pdf' });
    const setup = await get(download, './rechnung.pdf');

    expect(download.received).toEqual([{ address: ADDRESS, fileId: FILE.id, destPath: './rechnung.pdf' }]);
    expect(setup.output).toEqual([['presentCaseFileDownloaded', { name: '#1042', file: FILE, destPath: './rechnung.pdf' }]]);
  });

  it.each([
    ['a path that is taken', new WaldeValidationError('./a.pdf already exists.', { destPath: './a.pdf' }), './a.pdf already exists. Choose another path for --out.'],
    ['a path that cannot be written', new WaldeLocalError('The file "./a.pdf" cannot be written: no such directory', new Error('no such directory')), 'The file "./a.pdf" cannot be written: no such directory'],
    ['a file that does not exist', new WaldeCaseError('file-not-found', 'The case has no such file.'), 'The case has no such file.'],
  ])('tells %s', async (_, error, message) => {
    expect((await get(transfer<never>(error), './a.pdf')).output).toEqual([['presentFailure', { message, hint: null }]]);
  });

  it('leaves a download that broke off to the handler of all commands', async () => {
    const lost = new WaldeNetworkError('The file was not downloaded', undefined);
    await expect(get(transfer<never>(lost), './a.pdf')).rejects.toBe(lost);
  });
});

describe('walde case file add', () => {
  const add = async (attachFile: CaseChainDependencies['attachFile'], options: { path: string; contentType?: string }): Promise<ReturnType<typeof setupCaseCommand>> => {
    const setup = setupCaseCommand({}, { attachFile });
    await new CommandCaseFileAdd(setup.command, setup.presenter).execute({ case: '1042', ...options });
    return setup;
  };

  it.each([
    [{ path: './letter.docx' }, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    [{ path: './INVOICE.PDF' }, 'application/pdf'],
    [{ path: './invoice.pdf', contentType: 'text/plain' }, 'text/plain'],
    [{ path: './notes', contentType: 'text/plain' }, 'text/plain'],
  ])('attaches %j as %s', async (options, contentType) => {
    const attach = transfer(FILE);
    const setup = await add(attach, options);

    expect(attach.received).toEqual([{ address: ADDRESS, source: { path: options.path, contentType } }]);
    expect(setup.output).toEqual([['presentCaseFileAttached', { name: '#1042', file: FILE }]]);
  });

  it('asks for the content type of an extension it does not know, before it looks for the site', async () => {
    const setup = setupCaseCommand({});
    await expect(new CommandCaseFileAdd(setup.command, setup.presenter).execute({ case: '1042', path: './data.xyz' }))
      .rejects.toThrow("Cannot tell the content type of './data.xyz'; pass --content-type.");
    expect(setup.resolvedWith).toEqual([]);
  });

  it('tells why a file cannot be read', async () => {
    const missing = new WaldeLocalError('The file "./a.pdf" cannot be read: no such file', new Error('no such file'));
    expect((await add(transfer<never>(missing), { path: './a.pdf' })).output).toEqual([['presentFailure', { message: "Cannot read './a.pdf': no such file", hint: null }]]);
  });
});
