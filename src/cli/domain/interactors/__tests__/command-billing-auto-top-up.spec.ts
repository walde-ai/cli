import { describe, expect, it, vi } from 'vitest';
import { WaldeBillingError, err, ok } from '@walde.ai/sdk';
import type { AutoTopUp, AutoTopUpSettingsInput } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { BillingCommandContext } from '@/cli/domain/interactors/billing-command-context';
import {
  AutoTopUpRefusal,
  CommandBillingAutoTopUp,
  creditsWord,
  formatAutoTopUpEur,
  parseDecimalFlag,
} from '@/cli/domain/interactors/command-billing-auto-top-up';
import type { IBillingPresenter } from '@/cli/domain/ports/presenters/i-billing-presenter';

/** `walde billing auto-top-up` (spec issues/2026-12-19-stripe-billing, spec-03) over a fake chain. */

const HUB = 'https://hub.walde.ai/settings/billing';
const READ: AutoTopUp = {
  settings: { thresholdMicroCredits: 1000000, amountCredits: 5, monthlyLimitEurcent: 61500 },
  minimumThresholdMicroCredits: 1000000,
  state: { status: 'on' },
};

function install(read: AutoTopUp, answer: AutoTopUp | Error = read) {
  const sets: AutoTopUpSettingsInput[] = [];
  const autoTopUp = {
    get: () => ({ resolve: async () => ok(read) }),
    set: (input: AutoTopUpSettingsInput) => {
      sets.push(input);
      return { resolve: async () => (answer instanceof Error ? err(answer) : ok({ ...answer, settings: { thresholdMicroCredits: input.thresholdMicroCredits, amountCredits: input.amountCredits, monthlyLimitEurcent: input.monthlyLimitEurcent } })) };
    },
  };
  const context = { billing: { autoTopUp: () => autoTopUp }, hubUrl: HUB } as unknown as BillingCommandContext;
  const presenter = {
    presentAutoTopUp: vi.fn(),
    presentAutoTopUpOn: vi.fn(),
    presentAutoTopUpOff: vi.fn(),
  } as unknown as IBillingPresenter;
  return { command: new CommandBillingAutoTopUp(context, presenter), sets, presenter };
}

describe('auto top-up formatting helpers', () => {
  it('formats amounts, credits, and decimal flags', () => {
    expect(formatAutoTopUpEur(30750)).toBe('307.50 EUR');
    expect(formatAutoTopUpEur(1000000)).toBe('10,000.00 EUR');
    expect(creditsWord(1000000)).toBe('1 credit');
    expect(creditsWord(1500000)).toBe('1.5 credits');
    expect(creditsWord(2000000)).toBe('2 credits');
    expect(parseDecimalFlag('615', 2)).toBe(61500);
    expect(parseDecimalFlag('0.5', 2)).toBe(50);
    expect(parseDecimalFlag('1.234', 2)).toBeNull();
    expect(parseDecimalFlag('abc', 2)).toBeNull();
  });
});

describe('CommandBillingAutoTopUp', () => {
  it('shows the read', async () => {
    const { command, presenter } = install(READ);
    await command.show();
    expect(presenter.presentAutoTopUp).toHaveBeenCalledWith(READ, HUB);
  });

  it('sets the three values converted, enabled', async () => {
    const { command, sets, presenter } = install(READ);
    await command.set({ below: '1', buy: '5', limit: '615' });
    expect(sets).toEqual([{ enabled: true, thresholdMicroCredits: 1000000, amountCredits: 5, monthlyLimitEurcent: 61500 }]);
    expect(presenter.presentAutoTopUpOn).toHaveBeenCalledWith(READ.settings);
  });

  it('turns on and off with the stored values', async () => {
    const { command, sets, presenter } = install(READ);
    await command.on();
    await command.off();
    expect(sets.map((input) => input.enabled)).toEqual([true, false]);
    expect(sets[1]).toMatchObject(READ.settings);
    expect(presenter.presentAutoTopUpOff).toHaveBeenCalled();
  });

  it('turns off a never set up tenant without writing', async () => {
    const { command, sets, presenter } = install({ ...READ, settings: { ...READ.settings, monthlyLimitEurcent: 0 }, state: { status: 'off' } });
    await command.off();
    expect(sets).toEqual([]);
    expect(presenter.presentAutoTopUpOff).toHaveBeenCalled();
  });

  it.each([
    [{ below: '1', buy: '5.5', limit: '615' }, 'Whole credits only'],
    [{ below: '1', buy: '0', limit: '615' }, 'At least 1 credit'],
    [{ below: '1', buy: '101', limit: '615' }, 'At most 100 credits'],
  ])('refuses %o before writing with %s', async (flags, sentence) => {
    const { command, sets } = install(READ);
    const error = await command.set(flags).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AutoTopUpRefusal);
    expect((error as Error).message).toBe(sentence);
    expect(sets).toEqual([]);
  });

  it('refuses a malformed flag as a user error', async () => {
    const { command } = install(READ);
    await expect(command.set({ below: 'x', buy: '5', limit: '615' })).rejects.toBeInstanceOf(UserError);
  });

  it.each([
    [new WaldeBillingError('auto-top-up-threshold', 'below', { minimumThresholdMicroCredits: 1000000 }), { below: '0.5', buy: '5', limit: '615' }, 'Minimum 1 credit'],
    [new WaldeBillingError('auto-top-up-threshold', 'below', { minimumThresholdMicroCredits: 2000000 }), { below: '0.5', buy: '5', limit: '615' }, 'Minimum 2 credits'],
    [new WaldeBillingError('auto-top-up-limit', 'limit', { minimumEurcent: 30750, maximumEurcent: 1000000 }), { below: '1', buy: '5', limit: '100' }, 'At least 307.50 EUR, one top-up'],
    [new WaldeBillingError('auto-top-up-limit', 'limit', { minimumEurcent: 30750, maximumEurcent: 1000000 }), { below: '1', buy: '5', limit: '20000' }, 'At most 10,000.00 EUR'],
    [new WaldeBillingError('card-required', 'Add a card first.'), { below: '1', buy: '5', limit: '615' }, `Add a card first: ${HUB}`],
  ])('prints the hub sentence for %s', async (refusal, flags, sentence) => {
    const { command } = install(READ, refusal);
    const error = await command.set(flags).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AutoTopUpRefusal);
    expect((error as Error).message).toBe(sentence);
  });

  it('lets the member refusal through for the shared message', async () => {
    const forbidden = new WaldeBillingError('forbidden', 'Only account owners can manage billing.');
    const { command } = install(READ, forbidden);
    await expect(command.on()).rejects.toBe(forbidden);
  });
});
