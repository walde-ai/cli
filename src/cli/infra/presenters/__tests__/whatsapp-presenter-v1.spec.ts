import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WhatsAppNumber } from '@walde.ai/sdk';

import { WhatsAppPresenterV1, whatsappNumberWords, whatsappStatusRows, whatsappTemplateRows, whatsappTemplateWords } from '@/cli/infra/presenters/whatsapp-presenter-v1';

/** The surfaces of `walde whatsapp` (spec issues/2026-12-23-whatsapp-connector, spec-01, CLI), line by line. */

const numberOf = (phoneNumber: string, displayName: string): WhatsAppNumber => ({
  id: phoneNumber, messagingAccountId: '5', phoneNumber, displayName, state: 'active', problems: [], quality: 'high', connectedAt: '', usedBy: null,
});
const STAGES = [
  { stage: 'prod', receivers: [], numbers: [
    { identifier: 'default', number: numberOf('+390230561180', 'Panificio Borvano') }, { identifier: 'bookings', number: numberOf('+390230561194', 'Borvano Bookings') },
  ] },
  { stage: 'dev', receivers: [], numbers: [] },
];

function setUp() {
  const written: string[] = [];
  const plain = (text: string): void => { written.push(text.replace(/\u001b\[[0-9;]*m/g, '')); };
  const confirm = vi.fn(async (..._args: unknown[]) => true);
  return { presenter: new WhatsAppPresenterV1({ prompt: { confirm } as never, stdinIsTerminal: () => false, write: plain, writeError: plain }), written, confirm };
}

afterEach(() => { process.exitCode = undefined; });

describe('walde whatsapp status', () => {
  it('aligns the numbers and names the stages without one', () => {
    expect(whatsappStatusRows(STAGES)).toEqual([
      'prod   default    +39 02 3056 1180   Panificio Borvano   connected',
      'prod   bookings   +39 02 3056 1194   Borvano Bookings    connected',
      'dev    no number',
    ]);
    expect(whatsappStatusRows([])).toEqual([]);
  });

  it('says what stops a number', () => {
    expect(whatsappNumberWords({ state: 'active', problems: ['payment-missing', 'restricted'] })).toBe('no payment method at Meta, restricted by Meta');
    expect(whatsappNumberWords({ state: 'access-lost', problems: ['payment-missing'] })).toBe('disconnected');
  });

  it('prints JSON as the API answers it', () => {
    const { presenter, written } = setUp();
    presenter.presentStatusJson(STAGES);
    expect(JSON.parse(written.join(''))).toEqual({ stages: STAGES });
  });
});

describe('walde whatsapp use and release', () => {
  it('prints what changed, and asks for a move with the flag that skips the question', async () => {
    const { presenter, written, confirm } = setUp();
    presenter.presentUsed({ stage: 'dev', identifier: 'default', number: numberOf('+390230561180', 'x') });
    presenter.presentReleased({ stage: 'prod', identifier: 'bookings' });
    expect(written).toEqual(['dev receives and sends on +39 02 3056 1180 (default).\n', 'prod no longer uses the number bookings.\n']);
    await presenter.confirmMove({ phoneNumber: '+390230561180', projectName: 'Bakery Demo', fromStage: 'prod', toStage: 'dev' });
    expect(confirm).toHaveBeenCalledWith('+39 02 3056 1180 is used by Bakery Demo prod. Move it to dev?', false, { skipFlag: '--move' });
    await presenter.confirmRename({ phoneNumber: '+390230561180', stage: 'prod', fromIdentifier: 'default', toIdentifier: 'bookings' });
    expect(confirm).toHaveBeenLastCalledWith(
      'prod uses +39 02 3056 1180 as default. Rename it to bookings? Code that uses default stops sending.', false, { skipFlag: '--move' });
  });

  it('prints an error as one sentence and exits 1', () => {
    const { presenter, written } = setUp();
    presenter.presentError(new Error('no WhatsApp number is connected.'));
    expect(written).toEqual(['Error: no WhatsApp number is connected.\n']);
    expect(process.exitCode).toBe(1);
  });
});

describe('walde whatsapp template', () => {
  const review = (name: string, language: string, status: 'approved' | 'in-review' | 'rejected', change: { approvedBody?: string; rejectionReason?: string } = {}) => ({
    name, language, category: 'UTILITY', body: 'Pronto.', status, rejectionReason: '', approvedBody: '', ...change,
  });
  const TEMPLATES = [
    review('order-ready', 'it', 'approved'), review('order-ready', 'en', 'in-review', { approvedBody: 'Ready.' }), review('booking-reminder', 'it', 'in-review'),
    review('spring-offer', 'it', 'rejected', { rejectionReason: 'the text asks for personal data' }),
  ];

  it('aligns the templates with what Meta said about them', () => {
    expect(whatsappTemplateRows([{ identifier: 'default', templates: TEMPLATES }])).toEqual([
      'order-ready       it  approved',
      'order-ready       en  approved, change in review',
      'booking-reminder  it  in review',
      'spring-offer      it  rejected: the text asks for personal data',
    ]);
  });

  it('starts with the identifier when the stage has several numbers', () => {
    expect(whatsappTemplateRows([{ identifier: 'default', templates: [TEMPLATES[0]!] }, { identifier: 'bookings', templates: [TEMPLATES[2]!] }])).toEqual([
      'default   order-ready       it  approved',
      'bookings  booking-reminder  it  in review',
    ]);
  });

  it('says why a text is not at Meta yet, and that an earlier one is sent', () => {
    expect(whatsappTemplateWords({ status: 'submitting', approvedBody: 'Ready.', rejectionReason: 'Meta did not answer.' })).toBe('approved, change not at Meta yet: Meta did not answer.');
  });

  it('says what is missing when there is nothing to list, and names the file it wrote', () => {
    const { presenter, written } = setUp();
    presenter.presentTemplates('dev', []);
    presenter.presentTemplates('prod', [{ identifier: 'default', templates: [] }]);
    presenter.presentTemplateCreated('dev/cloud/src/templates/order-ready.ts');
    expect(written).toEqual([
      'dev has no WhatsApp number, so none of its templates is at Meta. Give it one with walde whatsapp use.\n',
      'The code of prod defines no WhatsApp template.\n',
      'Created dev/cloud/src/templates/order-ready.ts\n',
    ]);
  });
});

describe('walde whatsapp receive', () => {
  it('says how each task ended', () => {
    const { presenter, written } = setUp();
    presenter.presentReceived([
      { task: 'answer-customer', triggerId: 'on-whatsapp', runId: '1', outcome: { kind: 'succeeded', durationMs: 412 } },
      { task: 'archive', triggerId: 'on-whatsapp', runId: '2', outcome: { kind: 'failed', message: 'No room.', durationMs: 3 }, deadLetter: '.walde/dead/1.json' },
    ] as never);
    expect(written).toEqual(['answer-customer/on-whatsapp: succeeded in 412 ms\n', 'archive/on-whatsapp: failed: No room. — saved to .walde/dead/1.json\n']);
    expect(process.exitCode).toBeUndefined();
  });
});
