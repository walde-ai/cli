import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { UserError } from '@/cli/domain/exceptions';
import { CommandFeedCreate, type CommandFeedCreateOptions } from '../command-feed-create';
import { fakeFeedPresenter } from './feed-command-fakes';

describe('CommandFeedCreate', () => {
  let targetPath: string;

  beforeEach(() => {
    targetPath = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-cli-feed-create-'));
    fs.mkdirSync(path.join(targetPath, 'dev/cloud/src/user-pools'), { recursive: true });
    fs.writeFileSync(path.join(targetPath, 'dev/cloud/src/user-pools/customers.ts'), '// a user pool');
  });

  afterEach(() => {
    fs.rmSync(targetPath, { recursive: true, force: true });
  });

  async function create(options: Partial<CommandFeedCreateOptions>) {
    const presenter = fakeFeedPresenter();
    await new CommandFeedCreate(presenter).execute({ name: 'OrderStatus', param: [], targetPath, ...options });
    return presenter;
  }

  it('scaffolds a feed for the users of a pool, with its parameters', async () => {
    const presenter = await create({ pool: 'customers', param: ['orderId'] });

    expect(presenter.presentFeedCreated).toHaveBeenCalledWith({ name: 'OrderStatus', fileName: 'dev/cloud/src/feeds/order-status.ts', className: 'OrderStatus' });
    const source = fs.readFileSync(path.join(targetPath, 'dev/cloud/src/feeds/order-status.ts'), 'utf8');
    expect(source).toContain('WaldeAuth.pool(CustomersUserPool)');
    expect(source).toContain('z.object({ orderId: z.string() })');
  });

  it('scaffolds a public feed', async () => {
    await create({ name: 'Announcements', public: true });
    expect(fs.readFileSync(path.join(targetPath, 'dev/cloud/src/feeds/announcements.ts'), 'utf8')).toContain('WaldeAuth.public()');
  });

  it.each([
    ['nobody', {}],
    ['both', { public: true, pool: 'customers' }],
  ])('asks who may listen when it is told %s', async (_case, options) => {
    await expect(create(options)).rejects.toThrow(new UserError('Say who may listen: pass --public, or --pool <name> for the signed-in users of a pool.'));
    expect(fs.existsSync(path.join(targetPath, 'dev/cloud/src/feeds'))).toBe(false);
  });

  it('hands on the refusal of the scaffold', async () => {
    await expect(create({ pool: 'clients' })).rejects.toThrow(new UserError("This project declares no user pool named 'clients'. Pools: customers."));
  });
});
