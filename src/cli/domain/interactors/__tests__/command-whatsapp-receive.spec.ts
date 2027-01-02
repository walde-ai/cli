import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WaldeValidationError } from '@walde.ai/sdk';
import type { LocalEventDelivery } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { CommandWhatsAppReceive } from '@/cli/domain/interactors/whatsapp/command-whatsapp-receive';

/** `walde whatsapp receive` against the route of a running `walde dev`, whose requests are recorded. */

const DELIVERED = [{ task: 'answer-customer', triggerId: 'on-whatsapp', outcome: { kind: 'succeeded', durationMs: 412 } }];
const FROM = { from: '+393335550123', to: 'default', port: 3999 };

describe('walde whatsapp receive', () => {
  let answer: () => Response;
  let requests: { url: string; body: Record<string, unknown> }[];
  let presented: (readonly LocalEventDelivery[])[];
  let directory: string;

  beforeEach(() => {
    [requests, presented] = [[], []];
    answer = () => new Response(JSON.stringify({ eventId: 'event-1', delivered: DELIVERED }));
    vi.stubGlobal('fetch', async (url: string | URL, init: RequestInit) => {
      requests.push({ url: String(url), body: JSON.parse(String(init.body)) as Record<string, unknown> });
      return answer();
    });
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-whatsapp-receive-'));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  const receive = async (options: Partial<Parameters<CommandWhatsAppReceive['execute']>[0]>): Promise<void> => {
    await new CommandWhatsAppReceive({ presentReceived: (delivered) => { presented.push(delivered); } }).execute({ ...FROM, ...options });
  };
  const fileOf = (name: string): string => {
    fs.writeFileSync(path.join(directory, name), 'bytes');
    return path.join(directory, name);
  };

  it('delivers a text and presents how each task ended', async () => {
    await receive({ text: 'Is there bread?' });
    expect(requests).toMatchObject([{ url: 'http://127.0.0.1:3999/_walde/dev/whatsapp/messages', body: { from: FROM.from, to: 'default', text: 'Is there bread?', buttonId: null, file: null } }]);
    expect(presented).toEqual([DELIVERED]);
  });

  it('delivers a button, and a file with its bytes and its kind', async () => {
    await receive({ button: 'yes' });
    await receive({ text: 'The bill', file: fileOf('bill.pdf') });
    await receive({ file: fileOf('note.OPUS') });
    const base64 = Buffer.from('bytes').toString('base64');
    expect(requests.map(({ body }) => body)).toMatchObject([
      { text: '', buttonId: 'yes', file: null },
      { text: 'The bill', buttonId: null, file: { name: 'bill.pdf', contentType: 'application/pdf', base64 } },
      { text: '', file: { name: 'note.OPUS', contentType: 'audio/ogg', base64 } },
    ]);
  });

  it('refuses, before any request, an empty message and a file that it cannot send', async () => {
    await expect(receive({})).rejects.toThrow('needs what the customer sends: a text, --button <id> or --file <path>.');
    await expect(receive({ file: fileOf('data.xyz') })).rejects.toThrow('what kind of file');
    await expect(receive({ file: path.join(directory, 'missing.pdf') })).rejects.toBeInstanceOf(UserError);
    expect(requests).toEqual([]);
  });

  it('fails with the sentence of walde dev when no task receives the messages', async () => {
    answer = () => new Response(JSON.stringify({ code: 'no-receiver', error: 'no task receives WhatsApp messages.' }), { status: 404 });
    await expect(receive({ text: 'Hi' })).rejects.toBeInstanceOf(WaldeValidationError);
    await expect(receive({ text: 'Hi' })).rejects.toThrow('no task receives WhatsApp messages.');
    expect(presented).toEqual([]);
  });
});
